import { jest } from "@jest/globals";
import {
  BadRequestException,
  ConflictException,
  HttpException,
  NotFoundException,
} from "@nestjs/common";
import { BookingMode, BookingStatus } from "@prisma/client";
import type { PrismaService } from "../../common/prisma/prisma.service";
import type { BookingSummaryRow } from "./booking-policy.util";
import { BOOKING_SUMMARY_SELECT, BookingsService } from "./bookings.service";

interface MockBookingsPrisma {
  schedule: {
    findUnique: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    findMany: jest.Mock<(...args: unknown[]) => Promise<unknown[]>>;
    update: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
  booking: {
    create: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    findMany: jest.Mock<(...args: unknown[]) => Promise<unknown[]>>;
    count: jest.Mock<(...args: unknown[]) => Promise<number>>;
    findFirst: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    findUnique: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    update: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
  $queryRaw: jest.Mock<(...args: unknown[]) => Promise<Array<{ id: string }>>>;
  $transaction: jest.Mock<
    (fn: (tx: MockBookingsPrisma) => Promise<unknown>) => Promise<unknown>
  >;
}

const CUSTOMER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_CUSTOMER_ID = "99999999-9999-4999-8999-999999999999";
const STAFF_ID = "22222222-2222-4222-8222-222222222222";
const SERVICE_ID = "33333333-3333-4333-8333-333333333333";
const SERVICE_UNIT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SCHEDULE_ID = "44444444-4444-4444-8444-444444444444";
const SCHEDULE_2_ID = "44444444-4444-4444-8444-444444444445";
const BOOKING_ID = "55555555-5555-4555-8555-555555555555";
const BOOKING_2_ID = "55555555-5555-4555-8555-555555555556";

const BASE_NOW = new Date("2027-01-08T09:00:00.000Z");
const SLOT_START = new Date("2027-01-10T09:00:00.000Z");
const SLOT_END = new Date("2027-01-10T10:00:00.000Z");

function makeLockedSchedule(overrides: Record<string, unknown> = {}) {
  return {
    id: SCHEDULE_ID,
    startTime: SLOT_START,
    endTime: SLOT_END,
    capacity: 10,
    bookedCount: 2,
    isActive: true,
    serviceUnit: { isActive: true },
    service: {
      id: SERVICE_ID,
      price: 150_000,
      bookingMode: BookingMode.SHARED_ONLY,
      isActive: true,
      provider: { isActive: true },
      category: { isActive: true },
    },
    ...overrides,
  };
}

function makeBookingSummaryRow(
  overrides: Partial<BookingSummaryRow> = {},
): BookingSummaryRow {
  return {
    id: BOOKING_ID,
    customerId: CUSTOMER_ID,
    scheduleId: SCHEDULE_ID,
    processedById: null,
    cancelledById: null,
    quantity: 2,
    isExclusive: false,
    reservedSeats: 2,
    status: BookingStatus.PENDING,
    unitPrice: 150_000,
    totalPrice: 300_000n,
    cancellationFee: 0n,
    bookedAt: BASE_NOW,
    cancelledAt: null,
    createdAt: BASE_NOW,
    updatedAt: BASE_NOW,
    customer: {
      id: CUSTOMER_ID,
      email: "customer@booking.local",
      fullName: "Nguyen Van A",
    },
    schedule: {
      id: SCHEDULE_ID,
      serviceUnitId: SERVICE_UNIT_ID,
      serviceId: SERVICE_ID,
      startTime: SLOT_START,
      endTime: SLOT_END,
      capacity: 10,
      bookedCount: 4,
      isActive: true,
      serviceUnit: {
        id: SERVICE_UNIT_ID,
        name: "Default",
        isActive: true,
      },
      service: {
        id: SERVICE_ID,
        name: "Morning Strength",
        durationMinutes: 60,
        price: 150_000,
        bookingMode: BookingMode.SHARED_ONLY,
        isActive: true,
        provider: {
          id: "66666666-6666-4666-8666-666666666666",
          name: "Central Pavilion",
          isActive: true,
        },
        category: {
          id: "77777777-7777-4777-8777-777777777777",
          name: "Fitness",
          slug: "fitness",
          isActive: true,
        },
      },
    },
    ...overrides,
  };
}

function createMockPrisma(): MockBookingsPrisma {
  const mock: MockBookingsPrisma = {
    schedule: {
      findUnique: jest.fn(async () => null),
      findMany: jest.fn(async () => []),
      update: jest.fn(async () => ({})),
    },
    booking: {
      create: jest.fn(async () => null),
      findMany: jest.fn(async () => []),
      count: jest.fn(async () => 0),
      findFirst: jest.fn(async () => null),
      findUnique: jest.fn(async () => null),
      update: jest.fn(async () => null),
    },
    $queryRaw: jest.fn(async () => [{ id: SCHEDULE_ID }]),
    $transaction: jest.fn(async (fn) => fn(mock)),
  };
  return mock;
}

async function expectHttpErrorCode(
  promise: Promise<unknown>,
  ErrorClass: new (...args: never[]) => HttpException,
  expectedCode: string,
): Promise<void> {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }

  expect(caught).toBeInstanceOf(ErrorClass);
  if (caught instanceof HttpException) {
    const response = caught.getResponse();
    expect(typeof response === "object" && response !== null).toBe(true);
    expect((response as { code?: unknown }).code).toBe(expectedCode);
  }
}

describe("BookingsService", () => {
  let mockPrisma: MockBookingsPrisma;
  let service: BookingsService;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(BASE_NOW);
    mockPrisma = createMockPrisma();
    service = new BookingsService(mockPrisma as unknown as PrismaService);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("defines BOOKING_SUMMARY_SELECT without customer passwordHash", () => {
    expect(BOOKING_SUMMARY_SELECT.customer.select).toEqual({
      id: true,
      email: true,
      fullName: true,
    });
    expect("passwordHash" in BOOKING_SUMMARY_SELECT.customer.select).toBe(
      false,
    );
    expect(BOOKING_SUMMARY_SELECT.schedule.select.serviceUnitId).toBe(true);
    expect(BOOKING_SUMMARY_SELECT.schedule.select.serviceUnit.select).toEqual({
      id: true,
      name: true,
      isActive: true,
    });
    expect(BOOKING_SUMMARY_SELECT.schedule.select.service.select).toMatchObject(
      {
        id: true,
        name: true,
        durationMinutes: true,
        price: true,
        bookingMode: true,
        isActive: true,
      },
    );
  });

  describe("create", () => {
    it("acquires schedule FOR UPDATE lock before reading schedule and normalizes UUIDs", async () => {
      mockPrisma.schedule.findUnique.mockResolvedValueOnce(
        makeLockedSchedule(),
      );
      mockPrisma.booking.create.mockResolvedValueOnce(makeBookingSummaryRow());

      const result = await service.create(CUSTOMER_ID.toUpperCase(), {
        scheduleId: SCHEDULE_ID.toUpperCase(),
        quantity: 2,
      });

      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
      expect(mockPrisma.$queryRaw).toHaveBeenCalledTimes(1);
      const rawArgs = mockPrisma.$queryRaw.mock.calls[0] as unknown[];
      const sqlStrings = rawArgs[0] as readonly string[];
      expect(sqlStrings.join("?")).toContain(
        "SELECT id FROM schedules WHERE id =",
      );
      expect(sqlStrings.join("?")).toContain("::uuid FOR UPDATE");
      expect(rawArgs[1]).toBe(SCHEDULE_ID);

      const lockOrder = mockPrisma.$queryRaw.mock.invocationCallOrder[0];
      const readOrder =
        mockPrisma.schedule.findUnique.mock.invocationCallOrder[0];
      const scheduleUpdateOrder =
        mockPrisma.schedule.update.mock.invocationCallOrder[0];
      const createOrder = mockPrisma.booking.create.mock.invocationCallOrder[0];

      expect(lockOrder).toBeLessThan(readOrder);
      expect(readOrder).toBeLessThan(scheduleUpdateOrder);
      expect(scheduleUpdateOrder).toBeLessThan(createOrder);

      expect(mockPrisma.schedule.findUnique).toHaveBeenCalledWith({
        where: { id: SCHEDULE_ID },
        select: {
          id: true,
          startTime: true,
          endTime: true,
          capacity: true,
          bookedCount: true,
          isActive: true,
          serviceUnit: { select: { isActive: true } },
          service: {
            select: {
              id: true,
              price: true,
              bookingMode: true,
              isActive: true,
              provider: { select: { isActive: true } },
              category: { select: { isActive: true } },
            },
          },
        },
      });
      expect(mockPrisma.schedule.update).toHaveBeenCalledWith({
        where: { id: SCHEDULE_ID },
        data: { bookedCount: { increment: 2 } },
      });
      expect(mockPrisma.booking.create).toHaveBeenCalledWith({
        data: {
          customerId: CUSTOMER_ID,
          scheduleId: SCHEDULE_ID,
          quantity: 2,
          isExclusive: false,
          reservedSeats: 2,
          status: BookingStatus.PENDING,
          unitPrice: 150_000,
          totalPrice: 300_000n,
          cancellationFee: 0n,
          bookedAt: BASE_NOW,
        },
        select: BOOKING_SUMMARY_SELECT,
      });

      expect(result.unitPrice).toBe(150_000);
      expect(result.totalPrice).toBe(300_000);
      expect(result.cancellationFee).toBe(0);
      expect(result.status).toBe(BookingStatus.PENDING);
    });

    it("throws 404 SCHEDULE_NOT_FOUND when schedule does not exist", async () => {
      mockPrisma.schedule.findUnique.mockResolvedValueOnce(null);

      await expectHttpErrorCode(
        service.create(CUSTOMER_ID, { scheduleId: SCHEDULE_ID, quantity: 1 }),
        NotFoundException,
        "SCHEDULE_NOT_FOUND",
      );
      expect(mockPrisma.schedule.update).not.toHaveBeenCalled();
      expect(mockPrisma.booking.create).not.toHaveBeenCalled();
    });

    it("rejects inactive schedule, serviceUnit, service, provider, and category in clear precedence order", async () => {
      mockPrisma.schedule.findUnique.mockResolvedValueOnce(
        makeLockedSchedule({
          isActive: false,
          serviceUnit: { isActive: false },
          service: {
            id: SERVICE_ID,
            price: 150_000,
            bookingMode: BookingMode.SHARED_ONLY,
            isActive: false,
            provider: { isActive: false },
            category: { isActive: false },
          },
        }),
      );
      await expectHttpErrorCode(
        service.create(CUSTOMER_ID, { scheduleId: SCHEDULE_ID, quantity: 1 }),
        BadRequestException,
        "INACTIVE_SCHEDULE",
      );

      mockPrisma.schedule.findUnique.mockResolvedValueOnce(
        makeLockedSchedule({
          isActive: true,
          serviceUnit: { isActive: false },
          service: {
            id: SERVICE_ID,
            price: 150_000,
            bookingMode: BookingMode.SHARED_ONLY,
            isActive: false,
            provider: { isActive: false },
            category: { isActive: false },
          },
        }),
      );
      await expectHttpErrorCode(
        service.create(CUSTOMER_ID, { scheduleId: SCHEDULE_ID, quantity: 1 }),
        BadRequestException,
        "INACTIVE_SERVICE_UNIT",
      );

      mockPrisma.schedule.findUnique.mockResolvedValueOnce(
        makeLockedSchedule({
          isActive: true,
          serviceUnit: { isActive: true },
          service: {
            id: SERVICE_ID,
            price: 150_000,
            bookingMode: BookingMode.SHARED_ONLY,
            isActive: false,
            provider: { isActive: false },
            category: { isActive: false },
          },
        }),
      );
      await expectHttpErrorCode(
        service.create(CUSTOMER_ID, { scheduleId: SCHEDULE_ID, quantity: 1 }),
        BadRequestException,
        "INACTIVE_SERVICE",
      );

      mockPrisma.schedule.findUnique.mockResolvedValueOnce(
        makeLockedSchedule({
          isActive: true,
          serviceUnit: { isActive: true },
          service: {
            id: SERVICE_ID,
            price: 150_000,
            bookingMode: BookingMode.SHARED_ONLY,
            isActive: true,
            provider: { isActive: false },
            category: { isActive: false },
          },
        }),
      );
      await expectHttpErrorCode(
        service.create(CUSTOMER_ID, { scheduleId: SCHEDULE_ID, quantity: 1 }),
        BadRequestException,
        "INACTIVE_PROVIDER",
      );

      mockPrisma.schedule.findUnique.mockResolvedValueOnce(
        makeLockedSchedule({
          isActive: true,
          serviceUnit: { isActive: true },
          service: {
            id: SERVICE_ID,
            price: 150_000,
            bookingMode: BookingMode.SHARED_ONLY,
            isActive: true,
            provider: { isActive: true },
            category: { isActive: false },
          },
        }),
      );
      await expectHttpErrorCode(
        service.create(CUSTOMER_ID, { scheduleId: SCHEDULE_ID, quantity: 1 }),
        BadRequestException,
        "INACTIVE_CATEGORY",
      );

      expect(mockPrisma.schedule.update).not.toHaveBeenCalled();
      expect(mockPrisma.booking.create).not.toHaveBeenCalled();
    });

    it("evaluates now after acquiring lock and rejects past or started schedules with PAST_SCHEDULE", async () => {
      mockPrisma.$queryRaw.mockImplementationOnce(async () => {
        jest.setSystemTime(SLOT_START);
        return [{ id: SCHEDULE_ID }];
      });
      mockPrisma.schedule.findUnique.mockResolvedValueOnce(
        makeLockedSchedule({ startTime: SLOT_START }),
      );

      await expectHttpErrorCode(
        service.create(CUSTOMER_ID, { scheduleId: SCHEDULE_ID, quantity: 1 }),
        BadRequestException,
        "PAST_SCHEDULE",
      );
      expect(mockPrisma.schedule.update).not.toHaveBeenCalled();
      expect(mockPrisma.booking.create).not.toHaveBeenCalled();
    });

    it("supports EXCLUSIVE_ONLY flat pricing and BOTH buyout vs shared pricing", async () => {
      mockPrisma.schedule.findUnique.mockResolvedValueOnce(
        makeLockedSchedule({
          capacity: 6,
          bookedCount: 0,
          service: {
            id: SERVICE_ID,
            price: 500_000,
            bookingMode: BookingMode.EXCLUSIVE_ONLY,
            isActive: true,
            provider: { isActive: true },
            category: { isActive: true },
          },
        }),
      );
      mockPrisma.booking.create.mockResolvedValueOnce(
        makeBookingSummaryRow({
          quantity: 3,
          isExclusive: true,
          reservedSeats: 6,
          unitPrice: 500_000,
          totalPrice: 500_000n,
        }),
      );

      const exclusiveOnlyResult = await service.create(CUSTOMER_ID, {
        scheduleId: SCHEDULE_ID,
        quantity: 3,
      });
      expect(mockPrisma.schedule.update).toHaveBeenCalledWith({
        where: { id: SCHEDULE_ID },
        data: { bookedCount: { increment: 6 } },
      });
      expect(mockPrisma.booking.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            isExclusive: true,
            reservedSeats: 6,
            totalPrice: 500_000n,
          }),
        }),
      );
      expect(exclusiveOnlyResult.totalPrice).toBe(500_000);

      mockPrisma.schedule.findUnique.mockResolvedValueOnce(
        makeLockedSchedule({
          capacity: 4,
          bookedCount: 0,
          service: {
            id: SERVICE_ID,
            price: 250_000,
            bookingMode: BookingMode.BOTH,
            isActive: true,
            provider: { isActive: true },
            category: { isActive: true },
          },
        }),
      );
      mockPrisma.booking.create.mockResolvedValueOnce(
        makeBookingSummaryRow({
          quantity: 2,
          isExclusive: true,
          reservedSeats: 4,
          unitPrice: 250_000,
          totalPrice: 1_000_000n,
        }),
      );

      const bothBuyoutResult = await service.create(CUSTOMER_ID, {
        scheduleId: SCHEDULE_ID,
        quantity: 2,
        isExclusive: true,
      });
      expect(mockPrisma.schedule.update).toHaveBeenLastCalledWith({
        where: { id: SCHEDULE_ID },
        data: { bookedCount: { increment: 4 } },
      });
      expect(mockPrisma.booking.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            isExclusive: true,
            reservedSeats: 4,
            totalPrice: 1_000_000n,
          }),
        }),
      );
      expect(bothBuyoutResult.totalPrice).toBe(1_000_000);

      mockPrisma.schedule.findUnique.mockResolvedValueOnce(
        makeLockedSchedule({
          capacity: 4,
          bookedCount: 1,
          service: {
            id: SERVICE_ID,
            price: 250_000,
            bookingMode: BookingMode.BOTH,
            isActive: true,
            provider: { isActive: true },
            category: { isActive: true },
          },
        }),
      );
      mockPrisma.booking.create.mockResolvedValueOnce(
        makeBookingSummaryRow({
          quantity: 2,
          isExclusive: false,
          reservedSeats: 2,
          unitPrice: 250_000,
          totalPrice: 500_000n,
        }),
      );

      const bothSharedResult = await service.create(CUSTOMER_ID, {
        scheduleId: SCHEDULE_ID,
        quantity: 2,
      });
      expect(mockPrisma.schedule.update).toHaveBeenLastCalledWith({
        where: { id: SCHEDULE_ID },
        data: { bookedCount: { increment: 2 } },
      });
      expect(bothSharedResult.totalPrice).toBe(500_000);
    });

    it("propagates capacity conflicts and mode mismatches without mutating DB", async () => {
      mockPrisma.schedule.findUnique.mockResolvedValueOnce(
        makeLockedSchedule({ capacity: 4, bookedCount: 3 }),
      );
      await expectHttpErrorCode(
        service.create(CUSTOMER_ID, { scheduleId: SCHEDULE_ID, quantity: 2 }),
        ConflictException,
        "INSUFFICIENT_CAPACITY",
      );

      mockPrisma.schedule.findUnique.mockResolvedValueOnce(
        makeLockedSchedule({
          capacity: 4,
          bookedCount: 1,
          service: {
            id: SERVICE_ID,
            price: 250_000,
            bookingMode: BookingMode.BOTH,
            isActive: true,
            provider: { isActive: true },
            category: { isActive: true },
          },
        }),
      );
      await expectHttpErrorCode(
        service.create(CUSTOMER_ID, {
          scheduleId: SCHEDULE_ID,
          quantity: 1,
          isExclusive: true,
        }),
        ConflictException,
        "SLOT_NOT_EMPTY",
      );

      expect(mockPrisma.schedule.update).not.toHaveBeenCalled();
      expect(mockPrisma.booking.create).not.toHaveBeenCalled();
    });
  });

  describe("createBatch", () => {
    it("rejects duplicate scheduleId entries case-insensitively with 400 DUPLICATE_SCHEDULE_IN_BATCH before transaction", async () => {
      await expectHttpErrorCode(
        service.createBatch(CUSTOMER_ID, {
          items: [
            { scheduleId: SCHEDULE_ID.toUpperCase(), quantity: 1 },
            { scheduleId: SCHEDULE_ID.toLowerCase(), quantity: 2 },
          ],
        }),
        BadRequestException,
        "DUPLICATE_SCHEDULE_IN_BATCH",
      );

      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
      expect(mockPrisma.$queryRaw).not.toHaveBeenCalled();
    });

    it("locks schedules in ascending UUID order, preserves input order, and sums totalAmount in BigInt", async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([
        { id: SCHEDULE_ID },
        { id: SCHEDULE_2_ID },
      ]);
      mockPrisma.schedule.findMany.mockResolvedValueOnce([
        makeLockedSchedule({
          id: SCHEDULE_ID,
          capacity: 5,
          bookedCount: 0,
          service: {
            id: SERVICE_ID,
            price: 1_200_000_000,
            bookingMode: BookingMode.SHARED_ONLY,
            isActive: true,
            provider: { isActive: true },
            category: { isActive: true },
          },
        }),
        makeLockedSchedule({
          id: SCHEDULE_2_ID,
          capacity: 4,
          bookedCount: 0,
          service: {
            id: SERVICE_ID,
            price: 1_500_000_000,
            bookingMode: BookingMode.EXCLUSIVE_ONLY,
            isActive: true,
            provider: { isActive: true },
            category: { isActive: true },
          },
        }),
      ]);
      const row2 = makeBookingSummaryRow({
        id: BOOKING_2_ID,
        scheduleId: SCHEDULE_2_ID,
        quantity: 1,
        isExclusive: true,
        reservedSeats: 4,
        unitPrice: 1_500_000_000,
        totalPrice: 1_500_000_000n,
        schedule: {
          ...makeBookingSummaryRow().schedule,
          id: SCHEDULE_2_ID,
          bookedCount: 4,
        },
      });
      const row1 = makeBookingSummaryRow({
        id: BOOKING_ID,
        scheduleId: SCHEDULE_ID,
        quantity: 2,
        isExclusive: false,
        reservedSeats: 2,
        unitPrice: 1_200_000_000,
        totalPrice: 2_400_000_000n,
      });
      mockPrisma.booking.create
        .mockResolvedValueOnce(row2)
        .mockResolvedValueOnce(row1);

      const result = await service.createBatch(CUSTOMER_ID.toUpperCase(), {
        items: [
          { scheduleId: SCHEDULE_2_ID.toUpperCase(), quantity: 1 },
          { scheduleId: SCHEDULE_ID.toUpperCase(), quantity: 2 },
        ],
      });

      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
      expect(mockPrisma.$queryRaw).toHaveBeenCalledTimes(1);
      const rawArgs = mockPrisma.$queryRaw.mock.calls[0] as unknown[];
      const sqlText = (rawArgs[0] as readonly string[]).join("?");
      expect(sqlText).toContain("SELECT id FROM schedules WHERE id = ANY(");
      expect(sqlText).toContain("ORDER BY id ASC FOR UPDATE");
      expect(rawArgs[1]).toEqual([SCHEDULE_ID, SCHEDULE_2_ID]);

      const lockOrder = mockPrisma.$queryRaw.mock.invocationCallOrder[0];
      const readOrder =
        mockPrisma.schedule.findMany.mock.invocationCallOrder[0];
      const firstUpdateOrder =
        mockPrisma.schedule.update.mock.invocationCallOrder[0];
      expect(lockOrder).toBeLessThan(readOrder);
      expect(readOrder).toBeLessThan(firstUpdateOrder);

      expect(mockPrisma.schedule.findMany).toHaveBeenCalledWith({
        where: { id: { in: [SCHEDULE_ID, SCHEDULE_2_ID] } },
        select: {
          id: true,
          startTime: true,
          endTime: true,
          capacity: true,
          bookedCount: true,
          isActive: true,
          serviceUnit: { select: { isActive: true } },
          service: {
            select: {
              id: true,
              price: true,
              bookingMode: true,
              isActive: true,
              provider: { select: { isActive: true } },
              category: { select: { isActive: true } },
            },
          },
        },
      });

      expect(result.bookings).toHaveLength(2);
      expect(result.bookings[0].scheduleId).toBe(SCHEDULE_2_ID);
      expect(result.bookings[1].scheduleId).toBe(SCHEDULE_ID);
      expect(result.totalAmount).toBe(3_900_000_000);
    });

    it("throws 404 SCHEDULE_NOT_FOUND if any batch schedule is missing without mutating DB", async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ id: SCHEDULE_ID }]);
      mockPrisma.schedule.findMany.mockResolvedValueOnce([
        makeLockedSchedule({ id: SCHEDULE_ID }),
      ]);

      await expectHttpErrorCode(
        service.createBatch(CUSTOMER_ID, {
          items: [
            { scheduleId: SCHEDULE_ID, quantity: 1 },
            { scheduleId: SCHEDULE_2_ID, quantity: 1 },
          ],
        }),
        NotFoundException,
        "SCHEDULE_NOT_FOUND",
      );

      expect(mockPrisma.schedule.update).not.toHaveBeenCalled();
      expect(mockPrisma.booking.create).not.toHaveBeenCalled();
    });

    it("evaluates now once after lock and rejects INACTIVE_SERVICE_UNIT or PAST_SCHEDULE in batch", async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([
        { id: SCHEDULE_ID },
        { id: SCHEDULE_2_ID },
      ]);
      mockPrisma.schedule.findMany.mockResolvedValueOnce([
        makeLockedSchedule({ id: SCHEDULE_ID }),
        makeLockedSchedule({
          id: SCHEDULE_2_ID,
          serviceUnit: { isActive: false },
        }),
      ]);
      mockPrisma.booking.create.mockResolvedValueOnce(makeBookingSummaryRow());

      await expectHttpErrorCode(
        service.createBatch(CUSTOMER_ID, {
          items: [
            { scheduleId: SCHEDULE_ID, quantity: 1 },
            { scheduleId: SCHEDULE_2_ID, quantity: 1 },
          ],
        }),
        BadRequestException,
        "INACTIVE_SERVICE_UNIT",
      );

      mockPrisma.$queryRaw.mockImplementationOnce(async () => {
        jest.setSystemTime(SLOT_START);
        return [{ id: SCHEDULE_ID }];
      });
      mockPrisma.schedule.findMany.mockResolvedValueOnce([
        makeLockedSchedule({ id: SCHEDULE_ID, startTime: SLOT_START }),
      ]);

      await expectHttpErrorCode(
        service.createBatch(CUSTOMER_ID, {
          items: [{ scheduleId: SCHEDULE_ID, quantity: 1 }],
        }),
        BadRequestException,
        "PAST_SCHEDULE",
      );
    });
  });

  describe("listMine", () => {
    it("rejects inverted from > to range with 400 INVALID_TIME_RANGE", async () => {
      await expectHttpErrorCode(
        service.listMine(CUSTOMER_ID, {
          page: 1,
          limit: 10,
          from: "2027-01-12T00:00:00.000Z",
          to: "2027-01-10T00:00:00.000Z",
        }),
        BadRequestException,
        "INVALID_TIME_RANGE",
      );
      expect(mockPrisma.booking.findMany).not.toHaveBeenCalled();
    });

    it("filters by lowercase customerId, status, bookedAt range, sorts desc/asc, and paginates", async () => {
      mockPrisma.booking.findMany.mockResolvedValueOnce([
        makeBookingSummaryRow(),
      ]);
      mockPrisma.booking.count.mockResolvedValueOnce(11);

      const from = "2027-01-01T00:00:00.000Z";
      const to = "2027-01-31T23:59:59.999Z";
      const result = await service.listMine(CUSTOMER_ID.toUpperCase(), {
        page: 2,
        limit: 5,
        status: BookingStatus.CONFIRMED,
        from,
        to,
      });

      const expectedWhere = {
        customerId: CUSTOMER_ID,
        status: BookingStatus.CONFIRMED,
        bookedAt: {
          gte: new Date(from),
          lte: new Date(to),
        },
      };

      expect(mockPrisma.booking.findMany).toHaveBeenCalledWith({
        where: expectedWhere,
        select: BOOKING_SUMMARY_SELECT,
        orderBy: [{ bookedAt: "desc" }, { id: "asc" }],
        skip: 5,
        take: 5,
      });
      expect(mockPrisma.booking.count).toHaveBeenCalledWith({
        where: expectedWhere,
      });
      expect(result.data).toHaveLength(1);
      expect(result.data[0].totalPrice).toBe(300_000);
      expect(result.meta).toEqual({
        total: 11,
        page: 2,
        limit: 5,
        totalPages: 3,
      });
    });

    it("rejects unparseable timestamps with 400 INVALID_TIMESTAMP", async () => {
      await expectHttpErrorCode(
        service.listMine(CUSTOMER_ID, {
          page: 1,
          limit: 10,
          from: "not-a-timestamp",
        }),
        BadRequestException,
        "INVALID_TIMESTAMP",
      );
      expect(mockPrisma.booking.findMany).not.toHaveBeenCalled();
    });

    it("handles omitted bounds as well as single-sided from or to filters", async () => {
      mockPrisma.booking.findMany.mockResolvedValue([]);
      mockPrisma.booking.count.mockResolvedValue(0);

      await service.listMine(CUSTOMER_ID, { page: 1, limit: 10 });
      expect(mockPrisma.booking.findMany).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          where: { customerId: CUSTOMER_ID },
        }),
      );

      const fromOnly = "2027-01-05T00:00:00.000Z";
      await service.listMine(CUSTOMER_ID, {
        page: 1,
        limit: 10,
        from: fromOnly,
      });
      expect(mockPrisma.booking.findMany).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          where: {
            customerId: CUSTOMER_ID,
            bookedAt: { gte: new Date(fromOnly) },
          },
        }),
      );

      const toOnly = "2027-01-15T00:00:00.000Z";
      await service.listMine(CUSTOMER_ID, {
        page: 1,
        limit: 10,
        to: toOnly,
      });
      expect(mockPrisma.booking.findMany).toHaveBeenNthCalledWith(
        3,
        expect.objectContaining({
          where: {
            customerId: CUSTOMER_ID,
            bookedAt: { lte: new Date(toOnly) },
          },
        }),
      );
    });

    it("omits optional filters when not provided and accepts equal from and to timestamps", async () => {
      mockPrisma.booking.findMany.mockResolvedValueOnce([]);
      mockPrisma.booking.count.mockResolvedValueOnce(0);

      const exact = "2027-01-10T00:00:00.000Z";
      const result = await service.listMine(CUSTOMER_ID, {
        page: 1,
        limit: 10,
        from: exact,
        to: exact,
      });

      expect(mockPrisma.booking.findMany).toHaveBeenCalledWith({
        where: {
          customerId: CUSTOMER_ID,
          bookedAt: {
            gte: new Date(exact),
            lte: new Date(exact),
          },
        },
        select: BOOKING_SUMMARY_SELECT,
        orderBy: [{ bookedAt: "desc" }, { id: "asc" }],
        skip: 0,
        take: 10,
      });
      expect(result.meta.totalPages).toBe(0);
    });
  });

  describe("findMineById", () => {
    it("scopes lookup to customerId and returns mapped summary DTO", async () => {
      mockPrisma.booking.findFirst.mockResolvedValueOnce(
        makeBookingSummaryRow(),
      );

      const result = await service.findMineById(
        CUSTOMER_ID.toUpperCase(),
        BOOKING_ID.toUpperCase(),
      );

      expect(mockPrisma.booking.findFirst).toHaveBeenCalledWith({
        where: {
          id: BOOKING_ID,
          customerId: CUSTOMER_ID,
        },
        select: BOOKING_SUMMARY_SELECT,
      });
      expect(result.id).toBe(BOOKING_ID);
      expect(result.totalPrice).toBe(300_000);
    });

    it("throws 404 BOOKING_NOT_FOUND when missing or owned by another customer", async () => {
      mockPrisma.booking.findFirst.mockResolvedValueOnce(null);

      await expectHttpErrorCode(
        service.findMineById(OTHER_CUSTOMER_ID, BOOKING_ID),
        NotFoundException,
        "BOOKING_NOT_FOUND",
      );
    });
  });

  describe("cancelMine", () => {
    it("throws 404 BOOKING_NOT_FOUND before locking when booking does not exist or belongs to another customer", async () => {
      mockPrisma.booking.findUnique.mockResolvedValueOnce(null);
      await expectHttpErrorCode(
        service.cancelMine(CUSTOMER_ID, BOOKING_ID),
        NotFoundException,
        "BOOKING_NOT_FOUND",
      );

      mockPrisma.booking.findUnique.mockResolvedValueOnce({
        id: BOOKING_ID,
        customerId: OTHER_CUSTOMER_ID,
        scheduleId: SCHEDULE_ID,
      });
      await expectHttpErrorCode(
        service.cancelMine(CUSTOMER_ID, BOOKING_ID),
        NotFoundException,
        "BOOKING_NOT_FOUND",
      );

      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it("acquires schedule FOR UPDATE before booking re-read and cancels PENDING booking with 0% fee", async () => {
      mockPrisma.booking.findUnique.mockResolvedValueOnce({
        id: BOOKING_ID,
        customerId: CUSTOMER_ID,
        scheduleId: SCHEDULE_ID,
      });
      mockPrisma.booking.findFirst.mockResolvedValueOnce({
        id: BOOKING_ID,
        status: BookingStatus.PENDING,
        totalPrice: 300_000n,
        reservedSeats: 2,
        schedule: {
          id: SCHEDULE_ID,
          startTime: SLOT_START,
        },
      });
      const cancelledAt = BASE_NOW;
      mockPrisma.booking.update.mockResolvedValueOnce(
        makeBookingSummaryRow({
          status: BookingStatus.CANCELLED,
          cancellationFee: 0n,
          cancelledById: CUSTOMER_ID,
          cancelledAt,
          processedById: null,
        }),
      );

      const result = await service.cancelMine(
        CUSTOMER_ID.toUpperCase(),
        BOOKING_ID.toUpperCase(),
      );

      const lockOrder = mockPrisma.$queryRaw.mock.invocationCallOrder[0];
      const rereadOrder =
        mockPrisma.booking.findFirst.mock.invocationCallOrder[0];
      const scheduleUpdateOrder =
        mockPrisma.schedule.update.mock.invocationCallOrder[0];
      const bookingUpdateOrder =
        mockPrisma.booking.update.mock.invocationCallOrder[0];

      expect(lockOrder).toBeLessThan(rereadOrder);
      expect(rereadOrder).toBeLessThan(scheduleUpdateOrder);
      expect(scheduleUpdateOrder).toBeLessThan(bookingUpdateOrder);

      expect(mockPrisma.schedule.update).toHaveBeenCalledWith({
        where: { id: SCHEDULE_ID },
        data: { bookedCount: { decrement: 2 } },
      });

      const updateCall = mockPrisma.booking.update.mock.calls[0][0] as {
        data: Record<string, unknown>;
      };
      expect(updateCall.data).toEqual({
        status: BookingStatus.CANCELLED,
        cancellationFee: 0n,
        cancelledById: CUSTOMER_ID,
        cancelledAt,
      });
      expect("processedById" in updateCall.data).toBe(false);
      expect(result.status).toBe(BookingStatus.CANCELLED);
      expect(result.cancellationFee).toBe(0);
      expect(result.processedById).toBeNull();
    });

    it("cancels CONFIRMED >= 24h with 0% fee and < 24h with 50% fee while preserving processedById", async () => {
      // Exact 24h before SLOT_START -> 0% fee
      const exact24hBefore = new Date(SLOT_START.getTime() - 86_400_000);
      jest.setSystemTime(exact24hBefore);

      mockPrisma.booking.findUnique.mockResolvedValueOnce({
        id: BOOKING_ID,
        customerId: CUSTOMER_ID,
        scheduleId: SCHEDULE_ID,
      });
      mockPrisma.booking.findFirst.mockResolvedValueOnce({
        id: BOOKING_ID,
        status: BookingStatus.CONFIRMED,
        totalPrice: 150_001n,
        reservedSeats: 4,
        schedule: { id: SCHEDULE_ID, startTime: SLOT_START },
      });
      mockPrisma.booking.update.mockResolvedValueOnce(
        makeBookingSummaryRow({
          status: BookingStatus.CANCELLED,
          processedById: STAFF_ID,
          cancelledById: CUSTOMER_ID,
          cancelledAt: exact24hBefore,
          totalPrice: 150_001n,
          cancellationFee: 0n,
          reservedSeats: 4,
        }),
      );

      const freeCancel = await service.cancelMine(CUSTOMER_ID, BOOKING_ID);
      expect(freeCancel.cancellationFee).toBe(0);
      expect(freeCancel.processedById).toBe(STAFF_ID);

      // Inside 24h window after lock acquisition -> 50% rounded half-up (75001)
      const inside24h = new Date(SLOT_START.getTime() - 86_399_999);
      mockPrisma.booking.findUnique.mockResolvedValueOnce({
        id: BOOKING_ID,
        customerId: CUSTOMER_ID,
        scheduleId: SCHEDULE_ID,
      });
      mockPrisma.$queryRaw.mockImplementationOnce(async () => {
        jest.setSystemTime(inside24h);
        return [{ id: SCHEDULE_ID }];
      });
      mockPrisma.booking.findFirst.mockResolvedValueOnce({
        id: BOOKING_ID,
        status: BookingStatus.CONFIRMED,
        totalPrice: 150_001n,
        reservedSeats: 4,
        schedule: { id: SCHEDULE_ID, startTime: SLOT_START },
      });
      mockPrisma.booking.update.mockResolvedValueOnce(
        makeBookingSummaryRow({
          status: BookingStatus.CANCELLED,
          processedById: STAFF_ID,
          cancelledById: CUSTOMER_ID,
          cancelledAt: inside24h,
          totalPrice: 150_001n,
          cancellationFee: 75_001n,
          reservedSeats: 4,
        }),
      );

      const feeCancel = await service.cancelMine(CUSTOMER_ID, BOOKING_ID);
      const secondUpdateCall = mockPrisma.booking.update.mock.calls[1][0] as {
        data: Record<string, unknown>;
      };
      expect(secondUpdateCall.data).toEqual({
        status: BookingStatus.CANCELLED,
        cancellationFee: 75_001n,
        cancelledById: CUSTOMER_ID,
        cancelledAt: inside24h,
      });
      expect("processedById" in secondUpdateCall.data).toBe(false);
      expect(feeCancel.cancellationFee).toBe(75_001);
      expect(feeCancel.processedById).toBe(STAFF_ID);
    });

    it("allows cancelling existing bookings on inactive schedule/service/provider/category before startTime", async () => {
      mockPrisma.booking.findUnique.mockResolvedValueOnce({
        id: BOOKING_ID,
        customerId: CUSTOMER_ID,
        scheduleId: SCHEDULE_ID,
      });
      mockPrisma.booking.findFirst.mockResolvedValueOnce({
        id: BOOKING_ID,
        status: BookingStatus.PENDING,
        totalPrice: 300_000n,
        reservedSeats: 2,
        schedule: { id: SCHEDULE_ID, startTime: SLOT_START },
      });
      mockPrisma.booking.update.mockResolvedValueOnce(
        makeBookingSummaryRow({
          status: BookingStatus.CANCELLED,
          cancelledById: CUSTOMER_ID,
          cancelledAt: BASE_NOW,
          schedule: {
            ...makeBookingSummaryRow().schedule,
            isActive: false,
            service: {
              ...makeBookingSummaryRow().schedule.service,
              isActive: false,
              provider: {
                ...makeBookingSummaryRow().schedule.service.provider,
                isActive: false,
              },
              category: {
                ...makeBookingSummaryRow().schedule.service.category,
                isActive: false,
              },
            },
          },
        }),
      );

      const result = await service.cancelMine(CUSTOMER_ID, BOOKING_ID);
      expect(result.status).toBe(BookingStatus.CANCELLED);
      expect(result.schedule.isActive).toBe(false);
    });

    it("throws 400 PAST_SCHEDULE_CANCELLATION at or after startTime and 409 INVALID_BOOKING_TRANSITION for terminal states", async () => {
      mockPrisma.booking.findUnique.mockResolvedValueOnce({
        id: BOOKING_ID,
        customerId: CUSTOMER_ID,
        scheduleId: SCHEDULE_ID,
      });
      mockPrisma.$queryRaw.mockImplementationOnce(async () => {
        jest.setSystemTime(SLOT_START);
        return [{ id: SCHEDULE_ID }];
      });
      mockPrisma.booking.findFirst.mockResolvedValueOnce({
        id: BOOKING_ID,
        status: BookingStatus.CONFIRMED,
        totalPrice: 300_000n,
        reservedSeats: 2,
        schedule: { id: SCHEDULE_ID, startTime: SLOT_START },
      });

      await expectHttpErrorCode(
        service.cancelMine(CUSTOMER_ID, BOOKING_ID),
        BadRequestException,
        "PAST_SCHEDULE_CANCELLATION",
      );

      jest.setSystemTime(BASE_NOW);
      for (const terminalStatus of [
        BookingStatus.CANCELLED,
        BookingStatus.REJECTED,
        BookingStatus.COMPLETED,
      ]) {
        mockPrisma.booking.findUnique.mockResolvedValueOnce({
          id: BOOKING_ID,
          customerId: CUSTOMER_ID,
          scheduleId: SCHEDULE_ID,
        });
        mockPrisma.booking.findFirst.mockResolvedValueOnce({
          id: BOOKING_ID,
          status: terminalStatus,
          totalPrice: 300_000n,
          reservedSeats: 2,
          schedule: { id: SCHEDULE_ID, startTime: SLOT_START },
        });

        await expectHttpErrorCode(
          service.cancelMine(CUSTOMER_ID, BOOKING_ID),
          ConflictException,
          "INVALID_BOOKING_TRANSITION",
        );
      }

      expect(mockPrisma.schedule.update).not.toHaveBeenCalled();
      expect(mockPrisma.booking.update).not.toHaveBeenCalled();
    });

    it("throws 404 BOOKING_NOT_FOUND if booking disappears before transactional re-read", async () => {
      mockPrisma.booking.findUnique.mockResolvedValueOnce({
        id: BOOKING_ID,
        customerId: CUSTOMER_ID,
        scheduleId: SCHEDULE_ID,
      });
      mockPrisma.booking.findFirst.mockResolvedValueOnce(null);

      await expectHttpErrorCode(
        service.cancelMine(CUSTOMER_ID, BOOKING_ID),
        NotFoundException,
        "BOOKING_NOT_FOUND",
      );
      expect(mockPrisma.schedule.update).not.toHaveBeenCalled();
      expect(mockPrisma.booking.update).not.toHaveBeenCalled();
    });
  });
});
