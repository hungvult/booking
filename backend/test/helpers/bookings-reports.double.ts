import { jest } from "@jest/globals";
import { INestApplication } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Test, TestingModule } from "@nestjs/testing";
import { BookingMode, BookingStatus, Prisma, Role } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { App } from "supertest/types";
import { AppModule } from "../../src/app.module";
import { configureApp } from "../../src/app.setup";
import { PrismaService } from "../../src/common/prisma/prisma.service";

export interface MemUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
}

export interface MemCategory {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
}

export interface MemProvider {
  id: string;
  name: string;
  isActive: boolean;
}

export interface MemService {
  id: string;
  providerId: string;
  categoryId: string;
  name: string;
  durationMinutes: number;
  price: number;
  capacity: number;
  bookingMode: BookingMode;
  isActive: boolean;
}

export interface MemServiceUnit {
  id: string;
  serviceId: string;
  name: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface MemSchedule {
  id: string;
  serviceUnitId: string;
  serviceId: string;
  startTime: Date;
  endTime: Date;
  capacity: number;
  bookedCount: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface MemBooking {
  id: string;
  customerId: string;
  scheduleId: string;
  processedById: string | null;
  cancelledById: string | null;
  quantity: number;
  isExclusive: boolean;
  reservedSeats: number;
  status: BookingStatus;
  unitPrice: number;
  totalPrice: bigint;
  cancellationFee: bigint;
  bookedAt: Date;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export const CUSTOMER_1_ID = "11111111-1111-4111-8111-111111111111";
export const CUSTOMER_2_ID = "11111111-1111-4111-8111-111111111112";
export const STAFF_ID = "22222222-2222-4222-8222-222222222222";
export const ADMIN_ID = "33333333-3333-4333-8333-333333333333";

export const CAT_ACTIVE_ID = "aaaa0001-0000-4000-8000-000000000001";
export const CAT_INACTIVE_ID = "aaaa0002-0000-4000-8000-000000000002";
export const PROV_ACTIVE_ID = "bbbb0001-0000-4000-8000-000000000001";
export const PROV_ALT_ID = "bbbb0002-0000-4000-8000-000000000002";
export const PROV_INACTIVE_ID = "bbbb0003-0000-4000-8000-000000000003";

export const SVC_SHARED_ID = "cccc0001-0000-4000-8000-000000000001";
export const SVC_SHARED_ODD_ID = "cccc0002-0000-4000-8000-000000000002";
export const SVC_EXCLUSIVE_ID = "cccc0003-0000-4000-8000-000000000003";
export const SVC_BOTH_ID = "cccc0004-0000-4000-8000-000000000004";
export const SVC_INACTIVE_ID = "cccc0005-0000-4000-8000-000000000005";
export const SVC_INACTIVE_PROV_ID = "cccc0006-0000-4000-8000-000000000006";
export const SVC_INACTIVE_CAT_ID = "cccc0007-0000-4000-8000-000000000007";

export const SLOT_SHARED_FAR_ID = "dddd0001-0000-4000-8000-000000000001";
export const SLOT_SHARED_NEAR_ID = "dddd0002-0000-4000-8000-000000000002";
export const SLOT_EXCLUSIVE_ID = "dddd0003-0000-4000-8000-000000000003";
export const SLOT_BOTH_SHARED_ID = "dddd0004-0000-4000-8000-000000000004";
export const SLOT_BOTH_BUYOUT_ID = "dddd0005-0000-4000-8000-000000000005";
export const SLOT_PAST_ID = "dddd0006-0000-4000-8000-000000000006";
export const SLOT_INACTIVE_ID = "dddd0007-0000-4000-8000-000000000007";
export const SLOT_INACTIVE_SVC_ID = "dddd0008-0000-4000-8000-000000000008";
export const SLOT_INACTIVE_PROV_ID = "dddd0009-0000-4000-8000-000000000009";
export const SLOT_INACTIVE_CAT_ID = "dddd0010-0000-4000-8000-000000000010";
export const SLOT_EDIT_GUARD_ID = "dddd0011-0000-4000-8000-000000000011";
export const SLOT_INACTIVE_UNIT_ID = "dddd0012-0000-4000-8000-000000000012";
export const UNIT_INACTIVE_ID = "eeee0002-0000-4000-8000-000000000001";

interface BookingWhereFilter {
  id?: string;
  customerId?: string;
  scheduleId?: string;
  isExclusive?: boolean;
  status?: BookingStatus | { in?: BookingStatus[] };
  bookedAt?: { gte?: Date; lte?: Date };
  schedule?: {
    serviceId?: string;
    serviceUnitId?: string;
    service?: { providerId?: string };
  };
}

function notFoundPrismaError(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError("Record not found", {
    code: "P2025",
    clientVersion: "6.19.3",
  });
}

function applyCountUpdate(
  current: number,
  patch: number | { increment?: number; decrement?: number } | undefined,
): number {
  if (patch === undefined) return current;
  if (typeof patch === "number") return patch;
  if (patch.increment !== undefined) return current + patch.increment;
  if (patch.decrement !== undefined) return current - patch.decrement;
  return current;
}

/** Creates an in-memory PrismaService double supporting bookings transactions, FOR UPDATE locks, and report SQL. */
export function createBookingsReportsPrismaDouble() {
  const now = new Date();
  const hoursFromNow = (hours: number) =>
    new Date(now.getTime() + hours * 3_600_000);

  const users: MemUser[] = [
    {
      id: CUSTOMER_1_ID,
      email: "customer1@booking.local",
      fullName: "Customer One",
      role: Role.CUSTOMER,
      isActive: true,
    },
    {
      id: CUSTOMER_2_ID,
      email: "customer2@booking.local",
      fullName: "Customer Two",
      role: Role.CUSTOMER,
      isActive: true,
    },
    {
      id: STAFF_ID,
      email: "staff@booking.local",
      fullName: "Staff Operator",
      role: Role.STAFF,
      isActive: true,
    },
    {
      id: ADMIN_ID,
      email: "admin@booking.local",
      fullName: "System Admin",
      role: Role.ADMIN,
      isActive: true,
    },
  ];

  const categories: MemCategory[] = [
    {
      id: CAT_ACTIVE_ID,
      name: "Fitness & Spa",
      slug: "fitness-spa",
      isActive: true,
    },
    {
      id: CAT_INACTIVE_ID,
      name: "Archived Category",
      slug: "archived-category",
      isActive: false,
    },
  ];

  const providers: MemProvider[] = [
    { id: PROV_ACTIVE_ID, name: "Central Pavilion", isActive: true },
    { id: PROV_ALT_ID, name: "Metro Court Club", isActive: true },
    { id: PROV_INACTIVE_ID, name: "Archived Provider", isActive: false },
  ];

  const services: MemService[] = [
    {
      id: SVC_SHARED_ID,
      providerId: PROV_ACTIVE_ID,
      categoryId: CAT_ACTIVE_ID,
      name: "Morning Strength",
      durationMinutes: 60,
      price: 150_000,
      capacity: 5,
      bookingMode: BookingMode.SHARED_ONLY,
      isActive: true,
    },
    {
      id: SVC_SHARED_ODD_ID,
      providerId: PROV_ACTIVE_ID,
      categoryId: CAT_ACTIVE_ID,
      name: "Express Mobility",
      durationMinutes: 60,
      price: 150_001,
      capacity: 5,
      bookingMode: BookingMode.SHARED_ONLY,
      isActive: true,
    },
    {
      id: SVC_EXCLUSIVE_ID,
      providerId: PROV_ALT_ID,
      categoryId: CAT_ACTIVE_ID,
      name: "Private Indoor Court",
      durationMinutes: 90,
      price: 420_000,
      capacity: 4,
      bookingMode: BookingMode.EXCLUSIVE_ONLY,
      isActive: true,
    },
    {
      id: SVC_BOTH_ID,
      providerId: PROV_ACTIVE_ID,
      categoryId: CAT_ACTIVE_ID,
      name: "Thermal Herbal Suite",
      durationMinutes: 60,
      price: 250_000,
      capacity: 4,
      bookingMode: BookingMode.BOTH,
      isActive: true,
    },
    {
      id: SVC_INACTIVE_ID,
      providerId: PROV_ACTIVE_ID,
      categoryId: CAT_ACTIVE_ID,
      name: "Paused Service",
      durationMinutes: 60,
      price: 100_000,
      capacity: 4,
      bookingMode: BookingMode.SHARED_ONLY,
      isActive: false,
    },
    {
      id: SVC_INACTIVE_PROV_ID,
      providerId: PROV_INACTIVE_ID,
      categoryId: CAT_ACTIVE_ID,
      name: "Inactive Provider Service",
      durationMinutes: 60,
      price: 100_000,
      capacity: 4,
      bookingMode: BookingMode.SHARED_ONLY,
      isActive: true,
    },
    {
      id: SVC_INACTIVE_CAT_ID,
      providerId: PROV_ACTIVE_ID,
      categoryId: CAT_INACTIVE_ID,
      name: "Inactive Category Service",
      durationMinutes: 60,
      price: 100_000,
      capacity: 4,
      bookingMode: BookingMode.SHARED_ONLY,
      isActive: true,
    },
  ];

  const serviceUnits: MemServiceUnit[] = [
    ...services.map((svc, idx) => ({
      id: `eeee0001-0000-4000-8000-00000000000${idx + 1}`,
      serviceId: svc.id,
      name: "Default",
      isActive: true,
      createdAt: now,
      updatedAt: now,
    })),
    {
      id: UNIT_INACTIVE_ID,
      serviceId: SVC_SHARED_ID,
      name: "Closed Unit",
      isActive: false,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const defaultUnitId = (serviceId: string): string =>
    serviceUnits.find((unit) => unit.serviceId === serviceId)!.id;

  const makeSlot = (
    id: string,
    serviceId: string,
    startOffsetHours: number,
    capacity: number,
    isActive = true,
  ): MemSchedule => ({
    id,
    serviceUnitId: defaultUnitId(serviceId),
    serviceId,
    startTime: hoursFromNow(startOffsetHours),
    endTime: hoursFromNow(startOffsetHours + 1),
    capacity,
    bookedCount: 0,
    isActive,
    createdAt: now,
    updatedAt: now,
  });

  const schedules: MemSchedule[] = [
    makeSlot(SLOT_SHARED_FAR_ID, SVC_SHARED_ID, 48, 5),
    makeSlot(SLOT_SHARED_NEAR_ID, SVC_SHARED_ODD_ID, 6, 5),
    makeSlot(SLOT_EXCLUSIVE_ID, SVC_EXCLUSIVE_ID, 48, 4),
    makeSlot(SLOT_BOTH_SHARED_ID, SVC_BOTH_ID, 48, 4),
    makeSlot(SLOT_BOTH_BUYOUT_ID, SVC_BOTH_ID, 48, 4),
    makeSlot(SLOT_PAST_ID, SVC_SHARED_ID, -2, 5),
    makeSlot(SLOT_INACTIVE_ID, SVC_SHARED_ID, 48, 5, false),
    makeSlot(SLOT_INACTIVE_SVC_ID, SVC_INACTIVE_ID, 48, 4),
    makeSlot(SLOT_INACTIVE_PROV_ID, SVC_INACTIVE_PROV_ID, 48, 4),
    makeSlot(SLOT_INACTIVE_CAT_ID, SVC_INACTIVE_CAT_ID, 48, 4),
    makeSlot(SLOT_EDIT_GUARD_ID, SVC_BOTH_ID, 72, 4),
    {
      ...makeSlot(SLOT_INACTIVE_UNIT_ID, SVC_SHARED_ID, 48, 5),
      serviceUnitId: UNIT_INACTIVE_ID,
    },
  ];

  const bookings: MemBooking[] = [];

  const attachServiceRelations = (svc: MemService) => ({
    ...svc,
    provider: providers.find((p) => p.id === svc.providerId)!,
    category: categories.find((c) => c.id === svc.categoryId)!,
    serviceUnits: serviceUnits.filter((unit) => unit.serviceId === svc.id),
  });

  const attachScheduleRelations = (slot: MemSchedule) => ({
    ...slot,
    serviceUnit: serviceUnits.find((unit) => unit.id === slot.serviceUnitId)!,
    service: attachServiceRelations(
      services.find((s) => s.id === slot.serviceId)!,
    ),
  });

  const attachBookingRelations = (booking: MemBooking) => {
    const customer = users.find((u) => u.id === booking.customerId)!;
    const slot = schedules.find((s) => s.id === booking.scheduleId)!;
    return {
      ...booking,
      customer: {
        id: customer.id,
        email: customer.email,
        fullName: customer.fullName,
      },
      schedule: attachScheduleRelations(slot),
    };
  };

  const filterBookings = (where?: BookingWhereFilter) =>
    bookings
      .map(attachBookingRelations)
      .filter((row) => {
        if (where?.id && row.id !== where.id) return false;
        if (where?.customerId && row.customerId !== where.customerId)
          return false;
        if (where?.scheduleId && row.scheduleId !== where.scheduleId)
          return false;
        if (
          where?.isExclusive !== undefined &&
          row.isExclusive !== where.isExclusive
        ) {
          return false;
        }
        if (where?.status !== undefined) {
          if (typeof where.status === "string") {
            if (row.status !== where.status) return false;
          } else if (where.status.in && !where.status.in.includes(row.status)) {
            return false;
          }
        }
        if (where?.bookedAt?.gte && row.bookedAt < where.bookedAt.gte) {
          return false;
        }
        if (where?.bookedAt?.lte && row.bookedAt > where.bookedAt.lte) {
          return false;
        }
        if (
          where?.schedule?.serviceId &&
          row.schedule.serviceId !== where.schedule.serviceId
        ) {
          return false;
        }
        if (
          where?.schedule?.serviceUnitId &&
          row.schedule.serviceUnitId !== where.schedule.serviceUnitId
        ) {
          return false;
        }
        if (
          where?.schedule?.service?.providerId &&
          row.schedule.service.provider.id !== where.schedule.service.providerId
        ) {
          return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          b.bookedAt.getTime() - a.bookedAt.getTime() ||
          (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
      );

  const computeReportsAggregate = (sql: string, values: unknown[]) => {
    let idx = 0;
    const fromDate = sql.includes('"booked_at" >= ?')
      ? (values[idx++] as Date)
      : undefined;
    const toDate = sql.includes('"booked_at" <= ?')
      ? (values[idx++] as Date)
      : undefined;

    const groups = new Map<
      string,
      {
        month: string;
        status: BookingStatus;
        count: bigint;
        gross_amount: bigint;
        cancellation_fees: bigint;
      }
    >();

    for (const row of bookings) {
      if (fromDate && row.bookedAt < fromDate) continue;
      if (toDate && row.bookedAt > toDate) continue;
      const month = row.bookedAt.toISOString().slice(0, 7);
      const key = `${month}::${row.status}`;
      const existing = groups.get(key) ?? {
        month,
        status: row.status,
        count: 0n,
        gross_amount: 0n,
        cancellation_fees: 0n,
      };
      existing.count += 1n;
      existing.gross_amount += row.totalPrice;
      existing.cancellation_fees += row.cancellationFee;
      groups.set(key, existing);
    }

    return Array.from(groups.values()).sort((a, b) =>
      a.month < b.month ? -1 : a.month > b.month ? 1 : 0,
    );
  };

  let txChain: Promise<unknown> = Promise.resolve();

  const api = {
    serviceUnits,
    schedules,
    bookings,
    checkConnection: jest.fn(async () => undefined),
    $queryRaw: jest.fn(async (...args: unknown[]) => {
      const first = args[0];
      if (Array.isArray(first)) {
        const sqlText = first.join(" ");
        if (
          sqlText.includes("FROM schedules") &&
          sqlText.includes("FOR UPDATE")
        ) {
          const rawArg = args[1];
          if (Array.isArray(rawArg)) {
            const idSet = new Set(
              rawArg.map((id) =>
                typeof id === "string" ? id.toLowerCase() : "",
              ),
            );
            return schedules
              .filter((s) => idSet.has(s.id))
              .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
              .map((s) => ({ id: s.id }));
          }
          const scheduleId =
            typeof rawArg === "string" ? rawArg.toLowerCase() : "";
          return schedules
            .filter((s) => s.id === scheduleId)
            .map((s) => ({ id: s.id }));
        }
        return [];
      }
      if (typeof first === "object" && first !== null && "sql" in first) {
        const sqlObj = first as { sql: string; values: unknown[] };
        if (sqlObj.sql.includes('FROM "bookings"')) {
          return computeReportsAggregate(sqlObj.sql, sqlObj.values);
        }
      }
      return [];
    }),
    $transaction: jest.fn((fn: (tx: typeof api) => Promise<unknown>) => {
      const next = txChain.then(async () => {
        const schedulesSnapshot = schedules.map((s) => ({ ...s }));
        const bookingsSnapshot = bookings.map((b) => ({ ...b }));
        try {
          return await fn(api);
        } catch (error) {
          schedules.splice(0, schedules.length, ...schedulesSnapshot);
          bookings.splice(0, bookings.length, ...bookingsSnapshot);
          throw error;
        }
      });
      txChain = next.catch(() => undefined);
      return next;
    }),
    user: {
      findUnique: jest.fn(
        async ({ where }: { where: { id: string } }) =>
          users.find((u) => u.id.toLowerCase() === where.id.toLowerCase()) ??
          null,
      ),
    },
    schedule: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        const match = schedules.find(
          (slot) => slot.id === where.id.toLowerCase(),
        );
        return match ? attachScheduleRelations(match) : null;
      }),
      findMany: jest.fn(
        async ({ where }: { where?: { id?: { in?: string[] } } } = {}) => {
          const inIds = where?.id?.in?.map((id) => id.toLowerCase());
          const matched = inIds
            ? schedules.filter((slot) => inIds.includes(slot.id))
            : schedules;
          return matched.map(attachScheduleRelations);
        },
      ),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<Omit<MemSchedule, "bookedCount">> & {
            bookedCount?: number | { increment?: number; decrement?: number };
          };
        }) => {
          const row = schedules.find(
            (slot) => slot.id === where.id.toLowerCase(),
          );
          if (!row) throw notFoundPrismaError();
          const { bookedCount, ...rest } = data;
          Object.assign(row, rest, {
            bookedCount: applyCountUpdate(row.bookedCount, bookedCount),
            updatedAt: new Date(),
          });
          return attachScheduleRelations(row);
        },
      ),
    },
    booking: {
      create: jest.fn(
        async ({
          data,
        }: {
          data: {
            id?: string;
            customerId: string;
            scheduleId: string;
            processedById?: string | null;
            cancelledById?: string | null;
            quantity: number;
            isExclusive: boolean;
            reservedSeats: number;
            status?: BookingStatus;
            unitPrice: number;
            totalPrice: bigint;
            cancellationFee?: bigint;
            bookedAt?: Date;
            cancelledAt?: Date | null;
          };
        }) => {
          const createdAt = new Date();
          const row: MemBooking = {
            id: data.id ?? randomUUID(),
            customerId: data.customerId,
            scheduleId: data.scheduleId,
            processedById: data.processedById ?? null,
            cancelledById: data.cancelledById ?? null,
            quantity: data.quantity,
            isExclusive: data.isExclusive,
            reservedSeats: data.reservedSeats,
            status: data.status ?? BookingStatus.PENDING,
            unitPrice: data.unitPrice,
            totalPrice: BigInt(data.totalPrice),
            cancellationFee: BigInt(data.cancellationFee ?? 0n),
            bookedAt: data.bookedAt ?? createdAt,
            cancelledAt: data.cancelledAt ?? null,
            createdAt,
            updatedAt: createdAt,
          };
          bookings.push(row);
          return attachBookingRelations(row);
        },
      ),
      findMany: jest.fn(
        async (args?: {
          where?: BookingWhereFilter;
          skip?: number;
          take?: number;
        }) => {
          const filtered = filterBookings(args?.where);
          const skip = args?.skip ?? 0;
          const take = args?.take ?? filtered.length;
          return filtered.slice(skip, skip + take);
        },
      ),
      count: jest.fn(
        async (args?: { where?: BookingWhereFilter }) =>
          filterBookings(args?.where).length,
      ),
      findFirst: jest.fn(
        async ({ where }: { where: BookingWhereFilter }) =>
          filterBookings(where)[0] ?? null,
      ),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        const match = bookings.find((b) => b.id === where.id.toLowerCase());
        return match ? attachBookingRelations(match) : null;
      }),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<MemBooking>;
        }) => {
          const row = bookings.find((b) => b.id === where.id.toLowerCase());
          if (!row) throw notFoundPrismaError();
          Object.assign(row, data, { updatedAt: new Date() });
          return attachBookingRelations(row);
        },
      ),
    },
  };

  return api;
}

export interface BookingsReportsE2eContext {
  app: INestApplication<App>;
  prismaDouble: ReturnType<typeof createBookingsReportsPrismaDouble>;
  customer1Token: string;
  customer2Token: string;
  staffToken: string;
  adminToken: string;
}

/** Boots Nest AppModule with the in-memory Prisma double and issues role access tokens. */
export async function initBookingsReportsE2eApp(): Promise<BookingsReportsE2eContext> {
  const jwtService = new JwtService();
  const prismaDouble = createBookingsReportsPrismaDouble();
  const secret = process.env.JWT_ACCESS_SECRET ?? "";

  const [customer1Token, customer2Token, staffToken, adminToken] =
    await Promise.all([
      jwtService.signAsync(
        { sub: CUSTOMER_1_ID, type: "access" },
        { secret, expiresIn: "15m" },
      ),
      jwtService.signAsync(
        { sub: CUSTOMER_2_ID, type: "access" },
        { secret, expiresIn: "15m" },
      ),
      jwtService.signAsync(
        { sub: STAFF_ID, type: "access" },
        { secret, expiresIn: "15m" },
      ),
      jwtService.signAsync(
        { sub: ADMIN_ID, type: "access" },
        { secret, expiresIn: "15m" },
      ),
    ]);

  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(PrismaService)
    .useValue(prismaDouble)
    .compile();

  const app = moduleFixture.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();

  return {
    app,
    prismaDouble,
    customer1Token,
    customer2Token,
    staffToken,
    adminToken,
  };
}
