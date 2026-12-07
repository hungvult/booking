import { BadRequestException, ConflictException } from "@nestjs/common";
import { BookingMode, BookingStatus, Role } from "@prisma/client";
import { PrismaService } from "../../src/common/prisma/prisma.service";

export const INT4_MAX = 2_147_483_647;

/** Deletes all PostgreSQL test rows in strict FK-safe order (`booking` before `schedule`/`serviceUnit`/`user`). */
export async function cleanBookingsDatabase(
  prisma: PrismaService,
): Promise<void> {
  await prisma.booking.deleteMany();
  await prisma.schedule.deleteMany();
  await prisma.serviceUnit.deleteMany();
  await prisma.service.deleteMany();
  await prisma.provider.deleteMany();
  await prisma.category.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.user.deleteMany();
}

export async function createPgUsers(
  prisma: PrismaService,
  passwordHash: string,
  role: Role,
  count: number,
) {
  const prefix = `${role.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return Promise.all(
    Array.from({ length: count }, (_, idx) =>
      prisma.user.create({
        data: {
          email: `pg-${prefix}-${idx}@booking.local`,
          passwordHash,
          fullName: `PG ${role} ${idx}`,
          role,
          isActive: true,
        },
      }),
    ),
  );
}

export async function seedPgServiceAndSlot(
  prisma: PrismaService,
  options: {
    slugSuffix?: string;
    bookingMode: BookingMode;
    price: number;
    capacity: number;
    startOffsetHours: number;
  },
) {
  const tag =
    options.slugSuffix ??
    `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const category = await prisma.category.create({
    data: {
      name: `PG Category ${tag}`,
      slug: `pg-category-${tag}`,
      isActive: true,
    },
  });
  const provider = await prisma.provider.create({
    data: {
      name: `PG Provider ${tag}`,
      isActive: true,
    },
  });
  const service = await prisma.service.create({
    data: {
      providerId: provider.id,
      categoryId: category.id,
      name: `PG Service ${tag}`,
      durationMinutes: 60,
      price: options.price,
      capacity: options.capacity,
      bookingMode: options.bookingMode,
      isActive: true,
    },
  });
  const serviceUnit = await prisma.serviceUnit.create({
    data: {
      serviceId: service.id,
      name: "Default",
      isActive: true,
    },
  });
  const startTime = new Date(Date.now() + options.startOffsetHours * 3_600_000);
  const endTime = new Date(startTime.getTime() + 3_600_000);
  const slot = await prisma.schedule.create({
    data: {
      serviceUnitId: serviceUnit.id,
      serviceId: service.id,
      startTime,
      endTime,
      capacity: options.capacity,
      bookedCount: 0,
      isActive: true,
    },
  });
  return { category, provider, service, serviceUnit, slot };
}

/** Asserts `schedule.bookedCount` equals the sum of seat-holding bookings and stays within `[0, capacity]`. */
export async function assertScheduleSeatInvariant(
  prisma: PrismaService,
  scheduleId: string,
  expectedBookedCount: number,
): Promise<void> {
  const [slot, agg] = await Promise.all([
    prisma.schedule.findUniqueOrThrow({ where: { id: scheduleId } }),
    prisma.booking.aggregate({
      where: {
        scheduleId,
        status: {
          in: [
            BookingStatus.PENDING,
            BookingStatus.CONFIRMED,
            BookingStatus.COMPLETED,
          ],
        },
      },
      _sum: { reservedSeats: true },
    }),
  ]);
  const reservedSum = agg._sum.reservedSeats ?? 0;
  expect(slot.bookedCount).toBe(reservedSum);
  expect(slot.bookedCount).toBe(expectedBookedCount);
  expect(slot.bookedCount).toBeLessThanOrEqual(slot.capacity);
  expect(slot.bookedCount).toBeGreaterThanOrEqual(0);
}

export function partitionOutcomes<T>(
  outcomes: Array<PromiseSettledResult<T>>,
  expectedFulfilled: number,
  expectedRejected: number,
): {
  fulfilled: Array<PromiseFulfilledResult<T>>;
  rejected: PromiseRejectedResult[];
} {
  const fulfilled = outcomes.filter(
    (r): r is PromiseFulfilledResult<T> => r.status === "fulfilled",
  );
  const rejected = outcomes.filter(
    (r): r is PromiseRejectedResult => r.status === "rejected",
  );
  expect(fulfilled).toHaveLength(expectedFulfilled);
  expect(rejected).toHaveLength(expectedRejected);
  return { fulfilled, rejected };
}

export function assertAllRejectedWithCode(
  rejected: PromiseRejectedResult[],
  expectedCode: string,
): void {
  for (const failure of rejected) {
    expectConflictCode(failure.reason, expectedCode);
  }
}

export function expectConflictCode(
  reason: unknown,
  expectedCode: string,
): void {
  expect(reason).toBeInstanceOf(ConflictException);
  expect(reason).toMatchObject({
    status: 409,
    response: { code: expectedCode },
  });
}

export async function expectConflictAsync(
  promise: Promise<unknown>,
  expectedCode: string,
): Promise<void> {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  expectConflictCode(caught, expectedCode);
}

export async function expectBadRequestAsync(
  promise: Promise<unknown>,
  expectedCode: string,
): Promise<void> {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(BadRequestException);
  expect(caught).toMatchObject({
    status: 400,
    response: { code: expectedCode },
  });
}

export async function expectCheckConstraintFailure(
  promise: Promise<unknown>,
  constraintName: string,
): Promise<void> {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(Error);
  expect((caught as Error).message).toContain(constraintName);
}
