import { INestApplication } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Test, TestingModule } from "@nestjs/testing";
import { BookingMode, BookingStatus, Role } from "@prisma/client";
import bcrypt from "bcrypt";
import request from "supertest";
import { App } from "supertest/types";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/app.setup";
import { PrismaService } from "../src/common/prisma/prisma.service";
import { BookingsService } from "../src/modules/bookings/bookings.service";
import { ReportsService } from "../src/modules/reports/reports.service";
import { SchedulesService } from "../src/modules/schedules/schedules.service";
import {
  cleanBookingsDatabase,
  createPgUsers,
  expectBadRequestAsync,
  expectCheckConstraintFailure,
  expectConflictAsync,
  INT4_MAX,
  seedPgServiceAndSlot,
} from "./helpers/pg-bookings.helper";

describe("PostgreSQL Bookings Invariants, Schedule Locks & Reports Integration", () => {
  let moduleRef: TestingModule | undefined;
  let app: INestApplication<App> | undefined;
  let prisma: PrismaService;
  let bookingsService: BookingsService;
  let schedulesService: SchedulesService;
  let passwordHash: string;
  const jwtService = new JwtService();

  beforeAll(async () => {
    passwordHash = await bcrypt.hash("StrongPassword1!", 10);
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    prisma = moduleRef.get(PrismaService);
    bookingsService = moduleRef.get(BookingsService);
    schedulesService = moduleRef.get(SchedulesService);
  });

  beforeEach(async () => {
    await cleanBookingsDatabase(prisma);
  });

  afterAll(async () => {
    if (prisma) {
      await cleanBookingsDatabase(prisma);
    }
    await app?.close();
  });

  it("enforces PostgreSQL CHECK constraints across state, actor, exclusivity, and cancellation fee bounds", async () => {
    const [customer] = await createPgUsers(
      prisma,
      passwordHash,
      Role.CUSTOMER,
      1,
    );
    const [staff] = await createPgUsers(prisma, passwordHash, Role.STAFF, 1);
    const { slot } = await seedPgServiceAndSlot(prisma, {
      bookingMode: BookingMode.BOTH,
      price: 250_000,
      capacity: 4,
      startOffsetHours: 72,
    });

    // 1. bookings_processed_by_state_chk
    await expectCheckConstraintFailure(
      prisma.booking.create({
        data: {
          customerId: customer.id,
          scheduleId: slot.id,
          processedById: staff.id,
          quantity: 1,
          isExclusive: false,
          reservedSeats: 1,
          status: BookingStatus.PENDING,
          unitPrice: 250_000,
          totalPrice: 250_000n,
          cancellationFee: 0n,
        },
      }),
      "bookings_processed_by_state_chk",
    );

    await expectCheckConstraintFailure(
      prisma.booking.create({
        data: {
          customerId: customer.id,
          scheduleId: slot.id,
          processedById: null,
          quantity: 1,
          isExclusive: false,
          reservedSeats: 1,
          status: BookingStatus.CONFIRMED,
          unitPrice: 250_000,
          totalPrice: 250_000n,
          cancellationFee: 0n,
        },
      }),
      "bookings_processed_by_state_chk",
    );

    // 2. bookings_cancelled_fields_chk
    await expectCheckConstraintFailure(
      prisma.booking.create({
        data: {
          customerId: customer.id,
          scheduleId: slot.id,
          cancelledById: null,
          cancelledAt: null,
          quantity: 1,
          isExclusive: false,
          reservedSeats: 1,
          status: BookingStatus.CANCELLED,
          unitPrice: 250_000,
          totalPrice: 250_000n,
          cancellationFee: 0n,
        },
      }),
      "bookings_cancelled_fields_chk",
    );

    await expectCheckConstraintFailure(
      prisma.booking.create({
        data: {
          customerId: customer.id,
          scheduleId: slot.id,
          cancelledById: customer.id,
          cancelledAt: new Date(),
          quantity: 1,
          isExclusive: false,
          reservedSeats: 1,
          status: BookingStatus.PENDING,
          unitPrice: 250_000,
          totalPrice: 250_000n,
          cancellationFee: 0n,
        },
      }),
      "bookings_cancelled_fields_chk",
    );

    // 3. bookings_reserved_seats_exclusivity_chk
    await expectCheckConstraintFailure(
      prisma.booking.create({
        data: {
          customerId: customer.id,
          scheduleId: slot.id,
          quantity: 2,
          isExclusive: false,
          reservedSeats: 3,
          status: BookingStatus.PENDING,
          unitPrice: 250_000,
          totalPrice: 500_000n,
          cancellationFee: 0n,
        },
      }),
      "bookings_reserved_seats_exclusivity_chk",
    );

    // 4. bookings_cancellation_fee_bounds_chk
    await expectCheckConstraintFailure(
      prisma.booking.create({
        data: {
          customerId: customer.id,
          scheduleId: slot.id,
          processedById: staff.id,
          quantity: 1,
          isExclusive: false,
          reservedSeats: 1,
          status: BookingStatus.CONFIRMED,
          unitPrice: 250_000,
          totalPrice: 250_000n,
          cancellationFee: 100n,
        },
      }),
      "bookings_cancellation_fee_bounds_chk",
    );

    await expectCheckConstraintFailure(
      prisma.booking.create({
        data: {
          customerId: customer.id,
          scheduleId: slot.id,
          cancelledById: customer.id,
          cancelledAt: new Date(),
          quantity: 1,
          isExclusive: false,
          reservedSeats: 1,
          status: BookingStatus.CANCELLED,
          unitPrice: 250_000,
          totalPrice: 250_000n,
          cancellationFee: 300_000n,
        },
      }),
      "bookings_cancellation_fee_bounds_chk",
    );
  });

  it("enforces real SchedulesService.update 409 and 400 lock precedence", async () => {
    const [customer] = await createPgUsers(
      prisma,
      passwordHash,
      Role.CUSTOMER,
      1,
    );
    const [staff] = await createPgUsers(prisma, passwordHash, Role.STAFF, 1);
    const { slot } = await seedPgServiceAndSlot(prisma, {
      bookingMode: BookingMode.BOTH,
      price: 250_000,
      capacity: 4,
      startOffsetHours: 72,
    });

    const exclBooking = await bookingsService.create(customer.id, {
      scheduleId: slot.id,
      quantity: 1,
      isExclusive: true,
    });

    await expectConflictAsync(
      schedulesService.update(slot.id, {
        startTime: new Date(Date.now() + 96 * 3_600_000).toISOString(),
        endTime: new Date(Date.now() + 97 * 3_600_000).toISOString(),
      }),
      "SCHEDULE_HAS_BOOKINGS",
    );

    // EXCLUSIVE_BOOKING_EXISTS (409) takes precedence over CAPACITY_BELOW_BOOKED (400)
    await expectConflictAsync(
      schedulesService.update(slot.id, { capacity: 2 }),
      "EXCLUSIVE_BOOKING_EXISTS",
    );

    await bookingsService.cancelByStaff(exclBooking.id, staff.id);

    const updatedCap = await schedulesService.update(slot.id, { capacity: 6 });
    expect(updatedCap.capacity).toBe(6);

    // Time window stays locked even after cancellation because a booking references the schedule
    await expectConflictAsync(
      schedulesService.update(slot.id, {
        endTime: new Date(Date.now() + 74 * 3_600_000).toISOString(),
      }),
      "SCHEDULE_HAS_BOOKINGS",
    );

    // Shared booking holding 3 seats rejects capacity=2 with 400 CAPACITY_BELOW_BOOKED
    await bookingsService.create(customer.id, {
      scheduleId: slot.id,
      quantity: 3,
      isExclusive: false,
    });
    await expectBadRequestAsync(
      schedulesService.update(slot.id, { capacity: 2 }),
      "CAPACITY_BELOW_BOOKED",
    );
  });

  it("aggregates GET /api/v1/reports/bookings in PostgreSQL with UTC month boundaries, BigInt sums > INT4, and +07:00 filtering", async () => {
    if (!app) throw new Error("App not initialized");
    const server = app.getHttpServer();

    const [customer] = await createPgUsers(
      prisma,
      passwordHash,
      Role.CUSTOMER,
      1,
    );
    const [staff] = await createPgUsers(prisma, passwordHash, Role.STAFF, 1);
    const staffToken = await jwtService.signAsync(
      { sub: staff.id, type: "access" },
      { secret: process.env.JWT_ACCESS_SECRET, expiresIn: "15m" },
    );

    const { slot } = await seedPgServiceAndSlot(prisma, {
      bookingMode: BookingMode.BOTH,
      price: 600_000_000,
      capacity: 4,
      startOffsetHours: 48,
    });

    await seedBoundaryReportBookings(prisma, customer.id, staff.id, slot.id);

    const fullReport = await request(server)
      .get("/api/v1/reports/bookings")
      .set("Authorization", `Bearer ${staffToken}`)
      .expect(200);

    expect(fullReport.body.totalBookings).toBe(4);
    expect(fullReport.body.grossAmount).toBe(3_900_450_001);
    expect(fullReport.body.grossAmount).toBeGreaterThan(INT4_MAX);
    expect(fullReport.body.cancellationFees).toBe(150_001);
    expect(fullReport.body.realizedRevenue).toBe(3_900_150_001);
    expect(fullReport.body.realizedRevenue).toBeGreaterThan(INT4_MAX);

    expect(fullReport.body.byStatus).toEqual([
      {
        status: BookingStatus.PENDING,
        count: 1,
        grossAmount: 150_000,
        cancellationFees: 0,
        realizedRevenue: 0,
      },
      {
        status: BookingStatus.CONFIRMED,
        count: 1,
        grossAmount: 2_400_000_000,
        cancellationFees: 0,
        realizedRevenue: 2_400_000_000,
      },
      {
        status: BookingStatus.REJECTED,
        count: 0,
        grossAmount: 0,
        cancellationFees: 0,
        realizedRevenue: 0,
      },
      {
        status: BookingStatus.CANCELLED,
        count: 1,
        grossAmount: 300_001,
        cancellationFees: 150_001,
        realizedRevenue: 150_001,
      },
      {
        status: BookingStatus.COMPLETED,
        count: 1,
        grossAmount: 1_500_000_000,
        cancellationFees: 0,
        realizedRevenue: 1_500_000_000,
      },
    ]);

    expect(fullReport.body.byMonth).toEqual([
      {
        month: "2026-12",
        totalBookings: 1,
        pendingCount: 1,
        confirmedCount: 0,
        rejectedCount: 0,
        cancelledCount: 0,
        completedCount: 0,
        grossAmount: 150_000,
        cancellationFees: 0,
        realizedRevenue: 0,
      },
      {
        month: "2027-01",
        totalBookings: 2,
        pendingCount: 0,
        confirmedCount: 1,
        rejectedCount: 0,
        cancelledCount: 1,
        completedCount: 0,
        grossAmount: 2_400_300_001,
        cancellationFees: 150_001,
        realizedRevenue: 2_400_150_001,
      },
      {
        month: "2027-02",
        totalBookings: 1,
        pendingCount: 0,
        confirmedCount: 0,
        rejectedCount: 0,
        cancelledCount: 0,
        completedCount: 1,
        grossAmount: 1_500_000_000,
        cancellationFees: 0,
        realizedRevenue: 1_500_000_000,
      },
    ]);

    // Filter strictly to UTC January 2027 via +07:00 offset timestamps
    const janReport = await request(server)
      .get("/api/v1/reports/bookings")
      .set("Authorization", `Bearer ${staffToken}`)
      .query({
        from: "2027-01-01T07:00:00+07:00",
        to: "2027-02-01T06:59:59.999+07:00",
      })
      .expect(200);

    expect(janReport.body.totalBookings).toBe(2);
    expect(janReport.body.realizedRevenue).toBe(2_400_150_001);
    expect(janReport.body.byMonth).toHaveLength(1);
    expect(janReport.body.byMonth[0].month).toBe("2027-01");

    // Empty window preserves deterministic 5-status zero-fill
    const emptyReport = await request(server)
      .get("/api/v1/reports/bookings")
      .set("Authorization", `Bearer ${staffToken}`)
      .query({
        from: "2030-01-01T00:00:00.000Z",
        to: "2030-01-31T23:59:59.999Z",
      })
      .expect(200);

    expect(emptyReport.body.totalBookings).toBe(0);
    expect(emptyReport.body.byStatus).toHaveLength(5);
    expect(emptyReport.body.byMonth).toEqual([]);
  });

  it("groups booked_at strictly in UTC even when PostgreSQL session TIME ZONE is non-UTC (Asia/Ho_Chi_Minh)", async () => {
    const [customer] = await createPgUsers(
      prisma,
      passwordHash,
      Role.CUSTOMER,
      1,
    );
    const [staff] = await createPgUsers(prisma, passwordHash, Role.STAFF, 1);
    const { slot } = await seedPgServiceAndSlot(prisma, {
      bookingMode: BookingMode.BOTH,
      price: 600_000_000,
      capacity: 4,
      startOffsetHours: 48,
    });

    await seedBoundaryReportBookings(prisma, customer.id, staff.id, slot.id);

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL TIME ZONE 'Asia/Ho_Chi_Minh'`;
      const tzRows = await tx.$queryRaw<Array<{ tz: string }>>`
        SELECT CURRENT_SETTING('TIMEZONE') AS "tz"
      `;
      expect(tzRows[0]?.tz).toBe("Asia/Ho_Chi_Minh");

      const report = await new ReportsService(
        tx as unknown as PrismaService,
      ).getBookingsReport({});

      expect(report.totalBookings).toBe(4);
      expect(report.grossAmount).toBe(3_900_450_001);
      expect(report.realizedRevenue).toBe(3_900_150_001);
      expect(report.byMonth.map((m) => m.month)).toEqual([
        "2026-12",
        "2027-01",
        "2027-02",
      ]);
    });
  });
});

async function seedBoundaryReportBookings(
  prisma: PrismaService,
  customerId: string,
  staffId: string,
  scheduleId: string,
): Promise<void> {
  await prisma.booking.createMany({
    data: [
      {
        // 2027-01-01T06:30:00+07:00 -> must group into UTC 2026-12 even under Asia/Ho_Chi_Minh session TZ
        customerId,
        scheduleId,
        quantity: 1,
        isExclusive: false,
        reservedSeats: 1,
        status: BookingStatus.PENDING,
        unitPrice: 150_000,
        totalPrice: 150_000n,
        cancellationFee: 0n,
        bookedAt: new Date("2026-12-31T23:30:00.000Z"),
      },
      {
        customerId,
        scheduleId,
        processedById: staffId,
        quantity: 4,
        isExclusive: true,
        reservedSeats: 4,
        status: BookingStatus.CONFIRMED,
        unitPrice: 600_000_000,
        totalPrice: 2_400_000_000n,
        cancellationFee: 0n,
        bookedAt: new Date("2027-01-01T00:05:00.000Z"),
      },
      {
        // 2027-02-01T06:59:59.999+07:00 -> must group into UTC 2027-01 even under Asia/Ho_Chi_Minh session TZ
        customerId,
        scheduleId,
        processedById: staffId,
        cancelledById: customerId,
        quantity: 1,
        isExclusive: false,
        reservedSeats: 1,
        status: BookingStatus.CANCELLED,
        unitPrice: 300_001,
        totalPrice: 300_001n,
        cancellationFee: 150_001n,
        bookedAt: new Date("2027-01-31T23:59:59.999Z"),
        cancelledAt: new Date("2027-01-31T23:59:59.999Z"),
      },
      {
        customerId,
        scheduleId,
        processedById: staffId,
        quantity: 3,
        isExclusive: false,
        reservedSeats: 3,
        status: BookingStatus.COMPLETED,
        unitPrice: 500_000_000,
        totalPrice: 1_500_000_000n,
        cancellationFee: 0n,
        bookedAt: new Date("2027-02-01T00:00:00.000Z"),
      },
    ],
  });
}
