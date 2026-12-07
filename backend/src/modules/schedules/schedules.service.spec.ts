import { jest } from "@jest/globals";
import {
  BadRequestException,
  ConflictException,
  HttpException,
  NotFoundException,
} from "@nestjs/common";
import { BookingMode, BookingStatus, Prisma } from "@prisma/client";
import type { PrismaService } from "../../common/prisma/prisma.service";
import { SchedulesService } from "./schedules.service";

interface MockSchedulesPrisma {
  serviceUnit: {
    findUnique: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
  schedule: {
    findMany: jest.Mock<(...args: unknown[]) => Promise<unknown[]>>;
    count: jest.Mock<(...args: unknown[]) => Promise<number>>;
    findFirst: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    findUnique: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    create: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    update: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
  booking: {
    findFirst: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
  $queryRaw: jest.Mock<(...args: unknown[]) => Promise<Array<{ id: string }>>>;
  $transaction: jest.Mock<
    (fn: (tx: MockSchedulesPrisma) => Promise<unknown>) => Promise<unknown>
  >;
}

const SERVICE_ID = "33333333-3333-4333-8333-333333333333";
const SCHEDULE_ID = "44444444-4444-4444-8444-444444444444";
const UNIT_ID = "55555555-5555-4555-8555-555555555555";

function makeScheduleRow(overrides: Record<string, unknown> = {}) {
  return {
    id: SCHEDULE_ID,
    serviceUnitId: UNIT_ID,
    serviceId: SERVICE_ID,
    startTime: new Date("2027-01-10T09:00:00.000Z"),
    endTime: new Date("2027-01-10T10:00:00.000Z"),
    capacity: 10,
    bookedCount: 2,
    isActive: true,
    createdAt: new Date("2027-01-01T00:00:00.000Z"),
    updatedAt: new Date("2027-01-01T00:00:00.000Z"),
    serviceUnit: {
      id: UNIT_ID,
      name: "Default",
      isActive: true,
    },
    service: {
      id: SERVICE_ID,
      name: "Morning Strength",
      durationMinutes: 60,
      price: 150000,
      bookingMode: BookingMode.SHARED_ONLY,
      isActive: true,
      provider: { id: "p-1", name: "Central Pavilion", isActive: true },
      category: {
        id: "c-1",
        name: "Fitness",
        slug: "fitness",
        isActive: true,
      },
    },
    ...overrides,
  };
}

function createMockPrisma(): MockSchedulesPrisma {
  const mock: MockSchedulesPrisma = {
    serviceUnit: { findUnique: jest.fn(async () => null) },
    schedule: {
      findMany: jest.fn(async () => []),
      count: jest.fn(async () => 0),
      findFirst: jest.fn(async () => null),
      findUnique: jest.fn(async () => null),
      create: jest.fn(async () => null),
      update: jest.fn(async () => null),
    },
    booking: {
      findFirst: jest.fn(async () => null),
    },
    $queryRaw: jest.fn(async () => [{ id: SCHEDULE_ID }]),
    $transaction: jest.fn(async (fn) => fn(mock)),
  };
  return mock;
}

function makeExclusionError(): Prisma.PrismaClientUnknownRequestError {
  return new Prisma.PrismaClientUnknownRequestError(
    'conflicting key value violates exclusion constraint "schedules_unit_overlap_excl"',
    { clientVersion: "6.19.3" },
  );
}

describe("SchedulesService", () => {
  let mockPrisma: MockSchedulesPrisma;
  let service: SchedulesService;

  beforeEach(() => {
    mockPrisma = createMockPrisma();
    service = new SchedulesService(mockPrisma as unknown as PrismaService);
  });

  it("maps derived availability and remainingSeats and validates date range filters", async () => {
    await expect(
      service.listPublic({
        page: 1,
        limit: 10,
        from: "2027-01-12T00:00:00.000Z",
        to: "2027-01-10T00:00:00.000Z",
      }),
    ).rejects.toThrow(BadRequestException);

    mockPrisma.schedule.findMany.mockResolvedValueOnce([
      makeScheduleRow({ bookedCount: 10, isActive: true }),
      makeScheduleRow({ id: "slot-2", bookedCount: 2, isActive: false }),
    ]);
    mockPrisma.schedule.count.mockResolvedValueOnce(2);

    const result = await service.listManage({
      page: 1,
      limit: 10,
      serviceId: SERVICE_ID,
      serviceUnitId: UNIT_ID,
    });
    expect(mockPrisma.schedule.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          serviceId: SERVICE_ID,
          serviceUnitId: UNIT_ID,
        }),
      }),
    );
    expect(result.data[0]).toMatchObject({
      serviceUnitId: UNIT_ID,
      serviceUnit: { id: UNIT_ID, name: "Default", isActive: true },
      availability: "FULL",
      remainingSeats: 0,
    });
    expect(result.data[1]).toMatchObject({
      availability: "DISABLED",
      remainingSeats: 8,
    });

    mockPrisma.schedule.findMany.mockResolvedValueOnce([]);
    mockPrisma.schedule.count.mockResolvedValueOnce(0);
    await service.listPublic({ page: 1, limit: 10, serviceUnitId: UNIT_ID });
    expect(mockPrisma.schedule.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          isActive: true,
          serviceUnitId: UNIT_ID,
          serviceUnit: { isActive: true },
        }),
      }),
    );
  });

  it("filters active serviceUnit on findPublicById and throws NotFoundException when missing", async () => {
    mockPrisma.schedule.findFirst.mockResolvedValueOnce(null);
    await expect(service.findPublicById(SCHEDULE_ID)).rejects.toThrow(
      NotFoundException,
    );
    expect(mockPrisma.schedule.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: SCHEDULE_ID,
          isActive: true,
          serviceUnit: { isActive: true },
        }),
      }),
    );
  });

  it("creates schedules under serviceUnitId defaulting endTime and capacity from unit.service", async () => {
    mockPrisma.serviceUnit.findUnique.mockResolvedValueOnce({
      id: UNIT_ID,
      isActive: true,
      service: {
        id: SERVICE_ID,
        durationMinutes: 90,
        capacity: 6,
        isActive: true,
        provider: { isActive: true },
        category: { isActive: true },
      },
    });
    mockPrisma.schedule.create.mockResolvedValueOnce(
      makeScheduleRow({
        startTime: new Date("2027-01-10T09:00:00.000Z"),
        endTime: new Date("2027-01-10T10:30:00.000Z"),
        capacity: 6,
        bookedCount: 0,
      }),
    );

    const created = await service.create({
      serviceUnitId: UNIT_ID,
      startTime: "2027-01-10T09:00:00.000Z",
    });

    expect(created.remainingSeats).toBe(6);
    expect(created.serviceUnitId).toBe(UNIT_ID);
    expect(mockPrisma.schedule.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          serviceUnitId: UNIT_ID,
          serviceId: SERVICE_ID,
          startTime: new Date("2027-01-10T09:00:00.000Z"),
          endTime: new Date("2027-01-10T10:30:00.000Z"),
          capacity: 6,
          bookedCount: 0,
        }),
      }),
    );
  });

  it("rejects missing/inactive service unit, service, provider, category, inverted windows, and overlaps on create", async () => {
    mockPrisma.serviceUnit.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.create({
        serviceUnitId: UNIT_ID,
        startTime: "2027-01-10T09:00:00.000Z",
      }),
    ).rejects.toThrow(NotFoundException);

    mockPrisma.serviceUnit.findUnique.mockResolvedValueOnce({
      id: UNIT_ID,
      isActive: false,
      service: {
        id: SERVICE_ID,
        durationMinutes: 60,
        capacity: 10,
        isActive: true,
        provider: { isActive: true },
        category: { isActive: true },
      },
    });
    await expect(
      service.create({
        serviceUnitId: UNIT_ID,
        startTime: "2027-01-10T09:00:00.000Z",
      }),
    ).rejects.toMatchObject({
      status: 400,
      response: { code: "INACTIVE_SERVICE_UNIT" },
    });

    mockPrisma.serviceUnit.findUnique.mockResolvedValueOnce({
      id: UNIT_ID,
      isActive: true,
      service: {
        id: SERVICE_ID,
        durationMinutes: 60,
        capacity: 10,
        isActive: false,
        provider: { isActive: true },
        category: { isActive: true },
      },
    });
    await expect(
      service.create({
        serviceUnitId: UNIT_ID,
        startTime: "2027-01-10T09:00:00.000Z",
      }),
    ).rejects.toMatchObject({
      status: 400,
      response: { code: "INACTIVE_SERVICE" },
    });

    mockPrisma.serviceUnit.findUnique.mockResolvedValueOnce({
      id: UNIT_ID,
      isActive: true,
      service: {
        id: SERVICE_ID,
        durationMinutes: 60,
        capacity: 10,
        isActive: true,
        provider: { isActive: false },
        category: { isActive: true },
      },
    });
    await expect(
      service.create({
        serviceUnitId: UNIT_ID,
        startTime: "2027-01-10T09:00:00.000Z",
      }),
    ).rejects.toMatchObject({
      status: 400,
      response: { code: "INACTIVE_PROVIDER" },
    });

    mockPrisma.serviceUnit.findUnique.mockResolvedValueOnce({
      id: UNIT_ID,
      isActive: true,
      service: {
        id: SERVICE_ID,
        durationMinutes: 60,
        capacity: 10,
        isActive: true,
        provider: { isActive: true },
        category: { isActive: false },
      },
    });
    await expect(
      service.create({
        serviceUnitId: UNIT_ID,
        startTime: "2027-01-10T09:00:00.000Z",
      }),
    ).rejects.toMatchObject({
      status: 400,
      response: { code: "INACTIVE_CATEGORY" },
    });

    mockPrisma.serviceUnit.findUnique.mockResolvedValueOnce({
      id: UNIT_ID,
      isActive: true,
      service: {
        id: SERVICE_ID,
        durationMinutes: 60,
        capacity: 10,
        isActive: true,
        provider: { isActive: true },
        category: { isActive: true },
      },
    });
    await expect(
      service.create({
        serviceUnitId: UNIT_ID,
        startTime: "2027-01-10T10:00:00.000Z",
        endTime: "2027-01-10T09:00:00.000Z",
      }),
    ).rejects.toThrow(BadRequestException);

    mockPrisma.serviceUnit.findUnique.mockResolvedValueOnce({
      id: UNIT_ID,
      isActive: true,
      service: {
        id: SERVICE_ID,
        durationMinutes: 60,
        capacity: 10,
        isActive: true,
        provider: { isActive: true },
        category: { isActive: true },
      },
    });
    mockPrisma.schedule.create.mockRejectedValueOnce(makeExclusionError());
    await expect(
      service.create({
        serviceUnitId: UNIT_ID,
        startTime: "2027-01-10T09:00:00.000Z",
      }),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: "SCHEDULE_OVERLAP" },
    });
  });

  it("enforces time order, capacity >= bookedCount, overlap 409, and status unit checks", async () => {
    mockPrisma.schedule.findUnique.mockResolvedValueOnce({
      id: SCHEDULE_ID,
      startTime: new Date("2027-01-10T09:00:00.000Z"),
      endTime: new Date("2027-01-10T10:00:00.000Z"),
      capacity: 10,
      bookedCount: 4,
    });
    await expect(service.update(SCHEDULE_ID, { capacity: 3 })).rejects.toThrow(
      BadRequestException,
    );

    mockPrisma.schedule.findUnique.mockResolvedValueOnce({
      id: SCHEDULE_ID,
      startTime: new Date("2027-01-10T09:00:00.000Z"),
      endTime: new Date("2027-01-10T10:00:00.000Z"),
      capacity: 10,
      bookedCount: 0,
    });
    mockPrisma.booking.findFirst.mockResolvedValueOnce(null);
    mockPrisma.schedule.update.mockRejectedValueOnce(makeExclusionError());
    await expect(
      service.update(SCHEDULE_ID, {
        startTime: "2027-01-10T10:00:00.000Z",
        endTime: "2027-01-10T11:00:00.000Z",
      }),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: "SCHEDULE_OVERLAP" },
    });

    mockPrisma.schedule.findUnique.mockResolvedValueOnce({
      id: SCHEDULE_ID,
      startTime: new Date("2027-01-10T09:00:00.000Z"),
      endTime: new Date("2027-01-10T10:00:00.000Z"),
      capacity: 10,
      bookedCount: 4,
    });
    mockPrisma.schedule.update.mockResolvedValueOnce(
      makeScheduleRow({ capacity: 12, bookedCount: 4 }),
    );
    const updated = await service.update(SCHEDULE_ID, { capacity: 12 });
    expect(updated.remainingSeats).toBe(8);

    mockPrisma.schedule.findUnique.mockResolvedValueOnce({
      id: SCHEDULE_ID,
      serviceUnit: { isActive: true },
    });
    mockPrisma.schedule.update.mockResolvedValueOnce(
      makeScheduleRow({ isActive: false }),
    );
    const toggled = await service.updateStatus(SCHEDULE_ID, {
      isActive: false,
    });
    expect(toggled.availability).toBe("DISABLED");

    mockPrisma.schedule.findUnique.mockResolvedValueOnce({
      id: SCHEDULE_ID,
      serviceUnit: { isActive: false },
    });
    await expect(
      service.updateStatus(SCHEDULE_ID, { isActive: true }),
    ).rejects.toMatchObject({
      status: 400,
      response: { code: "INACTIVE_SERVICE_UNIT" },
    });

    mockPrisma.schedule.findUnique.mockResolvedValueOnce({
      id: SCHEDULE_ID,
      serviceUnit: { isActive: true },
    });
    mockPrisma.schedule.update.mockRejectedValueOnce(makeExclusionError());
    await expect(
      service.updateStatus(SCHEDULE_ID, { isActive: true }),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: "SCHEDULE_OVERLAP" },
    });

    mockPrisma.schedule.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.updateStatus(SCHEDULE_ID, { isActive: true }),
    ).rejects.toThrow(NotFoundException);
  });

  it("blocks changing schedule time window with 409 SCHEDULE_HAS_BOOKINGS when any booking exists", async () => {
    mockPrisma.schedule.findUnique.mockResolvedValueOnce({
      id: SCHEDULE_ID,
      startTime: new Date("2027-01-10T09:00:00.000Z"),
      endTime: new Date("2027-01-10T10:00:00.000Z"),
      capacity: 10,
      bookedCount: 0,
    });
    mockPrisma.booking.findFirst.mockResolvedValueOnce({ id: "booking-1" });

    let caught: unknown;
    try {
      await service.update(SCHEDULE_ID, {
        startTime: "2027-01-10T09:30:00.000Z",
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ConflictException);
    expect((caught as HttpException).getResponse()).toMatchObject({
      code: "SCHEDULE_HAS_BOOKINGS",
    });
    expect(mockPrisma.booking.findFirst).toHaveBeenCalledWith({
      where: { scheduleId: SCHEDULE_ID },
      select: { id: true },
    });
    expect(mockPrisma.schedule.update).not.toHaveBeenCalled();

    // Changing endTime is also blocked when any booking exists
    mockPrisma.schedule.findUnique.mockResolvedValueOnce({
      id: SCHEDULE_ID,
      startTime: new Date("2027-01-10T09:00:00.000Z"),
      endTime: new Date("2027-01-10T10:00:00.000Z"),
      capacity: 10,
      bookedCount: 0,
    });
    mockPrisma.booking.findFirst.mockResolvedValueOnce({ id: "booking-1" });

    await expect(
      service.update(SCHEDULE_ID, { endTime: "2027-01-10T11:00:00.000Z" }),
    ).rejects.toThrow(ConflictException);
    expect(mockPrisma.schedule.update).not.toHaveBeenCalled();
  });

  it("checks EXCLUSIVE_BOOKING_EXISTS (409) before CAPACITY_BELOW_BOOKED (400) when capacity changes", async () => {
    mockPrisma.schedule.findUnique.mockResolvedValueOnce({
      id: SCHEDULE_ID,
      startTime: new Date("2027-01-10T09:00:00.000Z"),
      endTime: new Date("2027-01-10T10:00:00.000Z"),
      capacity: 10,
      bookedCount: 10,
    });
    mockPrisma.booking.findFirst.mockResolvedValueOnce({ id: "booking-excl" });

    let caught: unknown;
    try {
      await service.update(SCHEDULE_ID, { capacity: 5 });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ConflictException);
    expect((caught as HttpException).getResponse()).toMatchObject({
      code: "EXCLUSIVE_BOOKING_EXISTS",
    });
    expect(mockPrisma.booking.findFirst).toHaveBeenCalledWith({
      where: {
        scheduleId: SCHEDULE_ID,
        isExclusive: true,
        status: {
          in: [
            BookingStatus.PENDING,
            BookingStatus.CONFIRMED,
            BookingStatus.COMPLETED,
          ],
        },
      },
      select: { id: true },
    });
    expect(mockPrisma.schedule.update).not.toHaveBeenCalled();
  });

  it("allows no-op unchanged timestamp/capacity resends and allows capacity edits when no active exclusive booking matches", async () => {
    mockPrisma.schedule.findUnique.mockResolvedValueOnce({
      id: SCHEDULE_ID,
      startTime: new Date("2027-01-10T09:00:00.000Z"),
      endTime: new Date("2027-01-10T10:00:00.000Z"),
      capacity: 10,
      bookedCount: 10,
    });
    mockPrisma.schedule.update.mockResolvedValueOnce(
      makeScheduleRow({ capacity: 10, bookedCount: 10 }),
    );

    const noopResult = await service.update(SCHEDULE_ID, {
      startTime: "2027-01-10T16:00:00+07:00",
      endTime: "2027-01-10T10:00:00.000Z",
      capacity: 10,
    });
    expect(noopResult.capacity).toBe(10);
    expect(mockPrisma.booking.findFirst).not.toHaveBeenCalled();

    // When only CANCELLED/REJECTED exclusive bookings exist, booking.findFirst with active status filter returns null
    mockPrisma.schedule.findUnique.mockResolvedValueOnce({
      id: SCHEDULE_ID,
      startTime: new Date("2027-01-10T09:00:00.000Z"),
      endTime: new Date("2027-01-10T10:00:00.000Z"),
      capacity: 10,
      bookedCount: 0,
    });
    mockPrisma.booking.findFirst.mockResolvedValueOnce(null);
    mockPrisma.schedule.update.mockResolvedValueOnce(
      makeScheduleRow({ capacity: 6, bookedCount: 0 }),
    );

    const updatedCap = await service.update(SCHEDULE_ID, { capacity: 6 });
    expect(updatedCap.capacity).toBe(6);
    expect(mockPrisma.booking.findFirst).toHaveBeenCalledWith({
      where: {
        scheduleId: SCHEDULE_ID,
        isExclusive: true,
        status: {
          in: [
            BookingStatus.PENDING,
            BookingStatus.CONFIRMED,
            BookingStatus.COMPLETED,
          ],
        },
      },
      select: { id: true },
    });
  });
});
