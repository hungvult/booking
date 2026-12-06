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
  service: {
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

function makeScheduleRow(overrides: Record<string, unknown> = {}) {
  return {
    id: SCHEDULE_ID,
    serviceId: SERVICE_ID,
    startTime: new Date("2027-01-10T09:00:00.000Z"),
    endTime: new Date("2027-01-10T10:00:00.000Z"),
    capacity: 10,
    bookedCount: 2,
    isActive: true,
    createdAt: new Date("2027-01-01T00:00:00.000Z"),
    updatedAt: new Date("2027-01-01T00:00:00.000Z"),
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
    service: { findUnique: jest.fn(async () => null) },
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
    });
    expect(result.data[0]).toMatchObject({
      availability: "FULL",
      remainingSeats: 0,
    });
    expect(result.data[1]).toMatchObject({
      availability: "DISABLED",
      remainingSeats: 8,
    });
  });

  it("throws NotFoundException on missing public schedule lookup", async () => {
    mockPrisma.schedule.findFirst.mockResolvedValueOnce(null);
    await expect(service.findPublicById(SCHEDULE_ID)).rejects.toThrow(
      NotFoundException,
    );
  });

  it("creates schedules defaulting endTime from service.durationMinutes and capacity from service.capacity", async () => {
    mockPrisma.service.findUnique.mockResolvedValueOnce({
      id: SERVICE_ID,
      durationMinutes: 90,
      capacity: 6,
      isActive: true,
      provider: { isActive: true },
      category: { isActive: true },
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
      serviceId: SERVICE_ID,
      startTime: "2027-01-10T09:00:00.000Z",
    });

    expect(created.remainingSeats).toBe(6);
    expect(mockPrisma.schedule.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          startTime: new Date("2027-01-10T09:00:00.000Z"),
          endTime: new Date("2027-01-10T10:30:00.000Z"),
          capacity: 6,
          bookedCount: 0,
        }),
      }),
    );
  });

  it("rejects inactive service, inactive provider, inactive category, and inverted time windows on create", async () => {
    mockPrisma.service.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.create({
        serviceId: SERVICE_ID,
        startTime: "2027-01-10T09:00:00.000Z",
      }),
    ).rejects.toThrow(NotFoundException);

    mockPrisma.service.findUnique.mockResolvedValueOnce({
      id: SERVICE_ID,
      durationMinutes: 60,
      capacity: 10,
      isActive: false,
      provider: { isActive: true },
      category: { isActive: true },
    });
    await expect(
      service.create({
        serviceId: SERVICE_ID,
        startTime: "2027-01-10T09:00:00.000Z",
      }),
    ).rejects.toThrow(BadRequestException);

    mockPrisma.service.findUnique.mockResolvedValueOnce({
      id: SERVICE_ID,
      durationMinutes: 60,
      capacity: 10,
      isActive: true,
      provider: { isActive: false },
      category: { isActive: true },
    });
    await expect(
      service.create({
        serviceId: SERVICE_ID,
        startTime: "2027-01-10T09:00:00.000Z",
      }),
    ).rejects.toThrow(BadRequestException);

    mockPrisma.service.findUnique.mockResolvedValueOnce({
      id: SERVICE_ID,
      durationMinutes: 60,
      capacity: 10,
      isActive: true,
      provider: { isActive: true },
      category: { isActive: false },
    });
    await expect(
      service.create({
        serviceId: SERVICE_ID,
        startTime: "2027-01-10T09:00:00.000Z",
      }),
    ).rejects.toThrow(BadRequestException);

    mockPrisma.service.findUnique.mockResolvedValueOnce({
      id: SERVICE_ID,
      durationMinutes: 60,
      capacity: 10,
      isActive: true,
      provider: { isActive: true },
      category: { isActive: true },
    });
    await expect(
      service.create({
        serviceId: SERVICE_ID,
        startTime: "2027-01-10T10:00:00.000Z",
        endTime: "2027-01-10T09:00:00.000Z",
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it("enforces time order and capacity >= bookedCount on transactional update and toggles status", async () => {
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
      bookedCount: 4,
    });
    mockPrisma.schedule.update.mockResolvedValueOnce(
      makeScheduleRow({ capacity: 12, bookedCount: 4 }),
    );
    const updated = await service.update(SCHEDULE_ID, { capacity: 12 });
    expect(updated.remainingSeats).toBe(8);

    mockPrisma.schedule.update.mockResolvedValueOnce(
      makeScheduleRow({ isActive: false }),
    );
    const toggled = await service.updateStatus(SCHEDULE_ID, {
      isActive: false,
    });
    expect(toggled.availability).toBe("DISABLED");

    mockPrisma.schedule.update.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("missing", {
        code: "P2025",
        clientVersion: "6.19.3",
      }),
    );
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
