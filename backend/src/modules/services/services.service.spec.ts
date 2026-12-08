import { jest } from "@jest/globals";
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { BookingMode, Prisma } from "@prisma/client";
import type { PrismaService } from "../../common/prisma/prisma.service";
import { ServicesService } from "./services.service";

interface MockServicesPrisma {
  provider: {
    findUnique: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
  category: {
    findUnique: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
  service: {
    findMany: jest.Mock<(...args: unknown[]) => Promise<unknown[]>>;
    count: jest.Mock<(...args: unknown[]) => Promise<number>>;
    findFirst: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    findUnique: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    findUniqueOrThrow: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    create: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    update: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
  serviceUnit: {
    findFirst: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    create: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    update: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
  $transaction: jest.Mock<
    (fn: (tx: MockServicesPrisma) => Promise<unknown>) => Promise<unknown>
  >;
}

const PROVIDER_ID = "11111111-1111-4111-8111-111111111111";
const CATEGORY_ID = "22222222-2222-4222-8222-222222222222";
const SERVICE_ID = "33333333-3333-4333-8333-333333333333";
const UNIT_ID = "55555555-5555-4555-8555-555555555555";

function createMockPrisma(): MockServicesPrisma {
  const mock: MockServicesPrisma = {
    provider: { findUnique: jest.fn(async () => null) },
    category: { findUnique: jest.fn(async () => null) },
    service: {
      findMany: jest.fn(async () => []),
      count: jest.fn(async () => 0),
      findFirst: jest.fn(async () => null),
      findUnique: jest.fn(async () => null),
      findUniqueOrThrow: jest.fn(async () => null),
      create: jest.fn(async () => null),
      update: jest.fn(async () => null),
    },
    serviceUnit: {
      findFirst: jest.fn(async () => null),
      create: jest.fn(async () => null),
      update: jest.fn(async () => null),
    },
    $transaction: jest.fn(async (fn) => fn(mock)),
  };
  return mock;
}

function makeUniqueError(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError("Unique constraint", {
    code: "P2002",
    clientVersion: "6.19.3",
  });
}

describe("ServicesService", () => {
  let mockPrisma: MockServicesPrisma;
  let service: ServicesService;

  beforeEach(() => {
    mockPrisma = createMockPrisma();
    service = new ServicesService(mockPrisma as unknown as PrismaService);
  });

  it("enforces active service/provider/category on listPublic and validates price range", async () => {
    await expect(
      service.listPublic({
        page: 1,
        limit: 10,
        minPrice: 300000,
        maxPrice: 100000,
      }),
    ).rejects.toThrow(BadRequestException);

    mockPrisma.service.findMany.mockResolvedValueOnce([]);
    mockPrisma.service.count.mockResolvedValueOnce(0);

    await service.listPublic({
      page: 1,
      limit: 10,
      search: "spa",
      categorySlug: "Wellness-Spa",
      bookingMode: BookingMode.BOTH,
      minPrice: 100000,
      maxPrice: 500000,
    });

    expect(mockPrisma.service.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          isActive: true,
          provider: { isActive: true },
          bookingMode: BookingMode.BOTH,
          price: { gte: 100000, lte: 500000 },
        }),
        select: expect.objectContaining({
          serviceUnits: expect.objectContaining({
            where: { isActive: true },
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          }),
        }),
      }),
    );
  });

  it("lists all matching services on listManage with isActive filtering and all serviceUnits", async () => {
    await service.listManage({
      page: 1,
      limit: 10,
      isActive: false,
      providerId: PROVIDER_ID,
    });

    expect(mockPrisma.service.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          isActive: false,
          providerId: PROVIDER_ID,
        }),
        select: expect.objectContaining({
          serviceUnits: expect.objectContaining({
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          }),
        }),
      }),
    );
    const call = mockPrisma.service.findMany.mock.calls[0]?.[0] as {
      select: { serviceUnits: { where?: unknown } };
    };
    expect(call.select.serviceUnits.where).toBeUndefined();
  });

  it("maps upcoming active schedules with serviceUnitId and active unit filter on findPublicById", async () => {
    const start = new Date("2027-01-10T09:00:00.000Z");
    const end = new Date("2027-01-10T10:00:00.000Z");
    const activeUnit = {
      id: UNIT_ID,
      serviceId: SERVICE_ID,
      name: "Suite 1",
      isActive: true,
      createdAt: new Date("2027-01-01T00:00:00.000Z"),
      updatedAt: new Date("2027-01-01T00:00:00.000Z"),
    };
    mockPrisma.service.findFirst.mockResolvedValueOnce({
      id: SERVICE_ID,
      providerId: PROVIDER_ID,
      categoryId: CATEGORY_ID,
      name: "Thermal Suite",
      description: null,
      durationMinutes: 60,
      price: 250000,
      capacity: 4,
      bookingMode: BookingMode.BOTH,
      isActive: true,
      provider: {
        id: PROVIDER_ID,
        name: "Spa",
        address: null,
        phone: null,
        isActive: true,
      },
      category: { id: CATEGORY_ID, name: "Spa", slug: "spa", isActive: true },
      serviceUnits: [activeUnit],
      schedules: [
        {
          id: "slot-1",
          serviceUnitId: UNIT_ID,
          startTime: start,
          endTime: end,
          capacity: 4,
          bookedCount: 1,
          isActive: true,
        },
        {
          id: "slot-2",
          serviceUnitId: UNIT_ID,
          startTime: start,
          endTime: end,
          capacity: 4,
          bookedCount: 4,
          isActive: true,
        },
      ],
    });

    const detail = await service.findPublicById(SERVICE_ID);
    expect(mockPrisma.service.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          schedules: expect.objectContaining({
            where: expect.objectContaining({
              isActive: true,
              serviceUnit: { isActive: true },
            }),
          }),
        }),
      }),
    );
    expect(detail.serviceUnits).toEqual([activeUnit]);
    expect(detail.upcomingSchedules).toEqual([
      expect.objectContaining({
        id: "slot-1",
        serviceUnitId: UNIT_ID,
        remainingSeats: 3,
        availability: "OPEN",
      }),
      expect.objectContaining({
        id: "slot-2",
        serviceUnitId: UNIT_ID,
        remainingSeats: 0,
        availability: "FULL",
      }),
    ]);

    mockPrisma.service.findFirst.mockResolvedValueOnce(null);
    await expect(service.findPublicById(SERVICE_ID)).rejects.toThrow(
      NotFoundException,
    );
  });

  it("validates active provider/category and per-provider unique name on create", async () => {
    mockPrisma.provider.findUnique.mockResolvedValueOnce(null);
    mockPrisma.category.findUnique.mockResolvedValueOnce({
      id: CATEGORY_ID,
      isActive: true,
    });
    await expect(
      service.create({
        providerId: PROVIDER_ID,
        categoryId: CATEGORY_ID,
        name: "Yoga",
        durationMinutes: 60,
        price: 100000,
        capacity: 10,
        bookingMode: BookingMode.SHARED_ONLY,
      }),
    ).rejects.toThrow(NotFoundException);

    mockPrisma.provider.findUnique.mockResolvedValueOnce({
      id: PROVIDER_ID,
      isActive: false,
    });
    mockPrisma.category.findUnique.mockResolvedValueOnce({
      id: CATEGORY_ID,
      isActive: true,
    });
    await expect(
      service.create({
        providerId: PROVIDER_ID,
        categoryId: CATEGORY_ID,
        name: "Yoga",
        durationMinutes: 60,
        price: 100000,
        capacity: 10,
        bookingMode: BookingMode.SHARED_ONLY,
      }),
    ).rejects.toThrow(BadRequestException);

    mockPrisma.provider.findUnique.mockResolvedValueOnce({
      id: PROVIDER_ID,
      isActive: true,
    });
    mockPrisma.category.findUnique.mockResolvedValueOnce({
      id: CATEGORY_ID,
      isActive: false,
    });
    await expect(
      service.create({
        providerId: PROVIDER_ID,
        categoryId: CATEGORY_ID,
        name: "Yoga",
        durationMinutes: 60,
        price: 100000,
        capacity: 10,
        bookingMode: BookingMode.SHARED_ONLY,
      }),
    ).rejects.toThrow(BadRequestException);

    mockPrisma.provider.findUnique.mockResolvedValueOnce({
      id: PROVIDER_ID,
      isActive: true,
    });
    mockPrisma.category.findUnique.mockResolvedValueOnce({
      id: CATEGORY_ID,
      isActive: true,
    });
    mockPrisma.service.findFirst.mockResolvedValueOnce(null);
    mockPrisma.service.create.mockRejectedValueOnce(makeUniqueError());
    await expect(
      service.create({
        providerId: PROVIDER_ID,
        categoryId: CATEGORY_ID,
        name: "Yoga",
        durationMinutes: 60,
        price: 100000,
        capacity: 10,
        bookingMode: BookingMode.SHARED_ONLY,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it("supports category reassignment, rejects inactive reassignment, and soft-deactivates services", async () => {
    const newCategoryId = "44444444-4444-4444-8444-444444444444";
    mockPrisma.service.findUnique.mockResolvedValueOnce({
      id: SERVICE_ID,
      providerId: PROVIDER_ID,
      categoryId: CATEGORY_ID,
    });
    mockPrisma.category.findUnique.mockResolvedValueOnce({
      id: newCategoryId,
      isActive: false,
    });

    await expect(
      service.update(SERVICE_ID, { categoryId: newCategoryId }),
    ).rejects.toThrow(BadRequestException);

    mockPrisma.service.findUnique.mockResolvedValueOnce({
      id: SERVICE_ID,
      providerId: PROVIDER_ID,
      categoryId: CATEGORY_ID,
    });
    mockPrisma.category.findUnique.mockResolvedValueOnce({
      id: newCategoryId,
      isActive: true,
    });
    mockPrisma.service.findFirst.mockResolvedValueOnce(null);
    mockPrisma.service.update.mockResolvedValueOnce({
      id: SERVICE_ID,
      categoryId: newCategoryId,
      name: "Updated Yoga",
    });

    const updated = await service.update(SERVICE_ID, {
      categoryId: newCategoryId,
      name: "Updated Yoga",
      durationMinutes: 90,
      bookingMode: BookingMode.EXCLUSIVE_ONLY,
    });
    expect(updated.name).toBe("Updated Yoga");

    mockPrisma.service.update.mockResolvedValueOnce({
      id: SERVICE_ID,
      isActive: false,
    });
    const deactivated = await service.updateStatus(SERVICE_ID, {
      isActive: false,
    });
    expect(deactivated.isActive).toBe(false);

    mockPrisma.service.update.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("missing", {
        code: "P2025",
        clientVersion: "6.19.3",
      }),
    );
    await expect(
      service.updateStatus(SERVICE_ID, { isActive: true }),
    ).rejects.toThrow(NotFoundException);
  });

  it("transactionally creates a Default active ServiceUnit when creating a service", async () => {
    const createdWithUnit = {
      id: SERVICE_ID,
      providerId: PROVIDER_ID,
      categoryId: CATEGORY_ID,
      name: "Yoga",
      description: null,
      durationMinutes: 60,
      price: 100000,
      capacity: 10,
      bookingMode: BookingMode.SHARED_ONLY,
      isActive: true,
      provider: {
        id: PROVIDER_ID,
        name: "Pavilion",
        address: null,
        phone: null,
        isActive: true,
      },
      category: {
        id: CATEGORY_ID,
        name: "Fitness",
        slug: "fitness",
        isActive: true,
      },
      serviceUnits: [
        {
          id: UNIT_ID,
          serviceId: SERVICE_ID,
          name: "Default",
          isActive: true,
          createdAt: new Date("2027-01-01T00:00:00.000Z"),
          updatedAt: new Date("2027-01-01T00:00:00.000Z"),
        },
      ],
      createdAt: new Date("2027-01-01T00:00:00.000Z"),
      updatedAt: new Date("2027-01-01T00:00:00.000Z"),
    };
    mockPrisma.provider.findUnique.mockResolvedValueOnce({
      id: PROVIDER_ID,
      isActive: true,
    });
    mockPrisma.category.findUnique.mockResolvedValueOnce({
      id: CATEGORY_ID,
      isActive: true,
    });
    mockPrisma.service.findFirst.mockResolvedValueOnce(null);
    mockPrisma.service.create.mockResolvedValueOnce({ id: SERVICE_ID });
    mockPrisma.serviceUnit.create.mockResolvedValueOnce({ id: UNIT_ID });
    mockPrisma.service.findUniqueOrThrow.mockResolvedValueOnce(createdWithUnit);

    const created = await service.create({
      providerId: PROVIDER_ID,
      categoryId: CATEGORY_ID,
      name: "Yoga",
      durationMinutes: 60,
      price: 100000,
      capacity: 10,
      bookingMode: BookingMode.SHARED_ONLY,
    });

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    expect(mockPrisma.serviceUnit.create).toHaveBeenCalledWith({
      data: {
        serviceId: SERVICE_ID,
        name: "Default",
        isActive: true,
      },
    });
    expect(created.serviceUnits).toHaveLength(1);
    expect(created.serviceUnits[0]?.name).toBe("Default");
  });

  it("creates, updates, and toggles service units with scoped 404 and 409 duplicate handling", async () => {
    mockPrisma.service.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.createUnit(SERVICE_ID, { name: "Court 1" }),
    ).rejects.toThrow(NotFoundException);

    mockPrisma.service.findUnique.mockResolvedValueOnce({ id: SERVICE_ID });
    mockPrisma.serviceUnit.findFirst.mockResolvedValueOnce({ id: UNIT_ID });
    await expect(
      service.createUnit(SERVICE_ID, { name: "court 1" }),
    ).rejects.toThrow(ConflictException);

    mockPrisma.service.findUnique.mockResolvedValueOnce({ id: SERVICE_ID });
    mockPrisma.serviceUnit.findFirst.mockResolvedValueOnce(null);
    mockPrisma.serviceUnit.create.mockRejectedValueOnce(makeUniqueError());
    await expect(
      service.createUnit(SERVICE_ID, { name: "Court 1" }),
    ).rejects.toThrow(ConflictException);

    mockPrisma.service.findUnique.mockResolvedValueOnce({ id: SERVICE_ID });
    mockPrisma.serviceUnit.findFirst.mockResolvedValueOnce(null);
    mockPrisma.serviceUnit.create.mockResolvedValueOnce({
      id: UNIT_ID,
      serviceId: SERVICE_ID,
      name: "Court 1",
      isActive: true,
    });
    const createdUnit = await service.createUnit(SERVICE_ID, {
      name: "Court 1",
    });
    expect(createdUnit.name).toBe("Court 1");

    // Scoped unit lookup misses when unit belongs to another service or is absent
    mockPrisma.service.findUnique.mockResolvedValueOnce({ id: SERVICE_ID });
    mockPrisma.serviceUnit.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.updateUnit(SERVICE_ID, UNIT_ID, { name: "Court 2" }),
    ).rejects.toThrow(NotFoundException);

    mockPrisma.service.findUnique.mockResolvedValueOnce({ id: SERVICE_ID });
    mockPrisma.serviceUnit.findFirst
      .mockResolvedValueOnce({ id: UNIT_ID })
      .mockResolvedValueOnce({ id: "other-unit" });
    await expect(
      service.updateUnit(SERVICE_ID, UNIT_ID, { name: "Court 2" }),
    ).rejects.toThrow(ConflictException);

    mockPrisma.service.findUnique.mockResolvedValueOnce({ id: SERVICE_ID });
    mockPrisma.serviceUnit.findFirst
      .mockResolvedValueOnce({ id: UNIT_ID })
      .mockResolvedValueOnce(null);
    mockPrisma.serviceUnit.update.mockResolvedValueOnce({
      id: UNIT_ID,
      serviceId: SERVICE_ID,
      name: "Court 2",
      isActive: true,
    });
    const renamed = await service.updateUnit(SERVICE_ID, UNIT_ID, {
      name: "Court 2",
    });
    expect(renamed.name).toBe("Court 2");

    mockPrisma.service.findUnique.mockResolvedValueOnce({ id: SERVICE_ID });
    mockPrisma.serviceUnit.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.updateUnitStatus(SERVICE_ID, UNIT_ID, { isActive: false }),
    ).rejects.toThrow(NotFoundException);

    mockPrisma.service.findUnique.mockResolvedValueOnce({ id: SERVICE_ID });
    mockPrisma.serviceUnit.findFirst.mockResolvedValueOnce({ id: UNIT_ID });
    mockPrisma.serviceUnit.update.mockResolvedValueOnce({
      id: UNIT_ID,
      serviceId: SERVICE_ID,
      name: "Court 2",
      isActive: false,
    });
    const deactivated = await service.updateUnitStatus(SERVICE_ID, UNIT_ID, {
      isActive: false,
    });
    expect(deactivated.isActive).toBe(false);
  });

  it("validates 8-day bounded availability windows and filters active units and upcoming slots", async () => {
    await expect(
      service.getPublicAvailability(SERVICE_ID, {
        from: "2027-01-10T00:00:00.000Z",
        to: "2027-01-10T00:00:00.000Z",
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.getPublicAvailability(SERVICE_ID, {
        from: "2027-01-10T00:00:00.000Z",
        to: "2027-01-18T00:00:00.001Z",
      }),
    ).rejects.toThrow(BadRequestException);

    mockPrisma.service.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.getPublicAvailability(SERVICE_ID, {
        from: "2027-01-10T00:00:00.000Z",
        to: "2027-01-18T00:00:00.000Z",
      }),
    ).rejects.toThrow(NotFoundException);

    const start = new Date("2027-01-12T09:00:00.000Z");
    const end = new Date("2027-01-12T10:00:00.000Z");
    mockPrisma.service.findFirst.mockResolvedValueOnce({
      id: SERVICE_ID,
      serviceUnits: [{ id: UNIT_ID, name: "Court 1", isActive: true }],
      schedules: [
        {
          id: "slot-1",
          serviceUnitId: UNIT_ID,
          startTime: start,
          endTime: end,
          capacity: 4,
          bookedCount: 1,
          isActive: true,
        },
      ],
    });

    const availability = await service.getPublicAvailability(SERVICE_ID, {
      from: "2027-01-10T00:00:00.000Z",
      to: "2027-01-18T00:00:00.000Z",
    });

    expect(availability).toEqual({
      serviceId: SERVICE_ID,
      serviceUnits: [{ id: UNIT_ID, name: "Court 1", isActive: true }],
      slots: [
        {
          id: "slot-1",
          serviceUnitId: UNIT_ID,
          startTime: start,
          endTime: end,
          capacity: 4,
          bookedCount: 1,
          remainingSeats: 3,
          isActive: true,
          availability: "OPEN",
        },
      ],
    });
  });
});
