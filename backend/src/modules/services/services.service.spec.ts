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
    create: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    update: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
}

const PROVIDER_ID = "11111111-1111-4111-8111-111111111111";
const CATEGORY_ID = "22222222-2222-4222-8222-222222222222";
const SERVICE_ID = "33333333-3333-4333-8333-333333333333";

function createMockPrisma(): MockServicesPrisma {
  return {
    provider: { findUnique: jest.fn(async () => null) },
    category: { findUnique: jest.fn(async () => null) },
    service: {
      findMany: jest.fn(async () => []),
      count: jest.fn(async () => 0),
      findFirst: jest.fn(async () => null),
      findUnique: jest.fn(async () => null),
      create: jest.fn(async () => null),
      update: jest.fn(async () => null),
    },
  };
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
      }),
    );
  });

  it("lists all matching services on listManage with isActive filtering", async () => {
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
      }),
    );
  });

  it("maps upcoming active schedules with derived availability on findPublicById", async () => {
    const start = new Date("2027-01-10T09:00:00.000Z");
    const end = new Date("2027-01-10T10:00:00.000Z");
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
      schedules: [
        {
          id: "slot-1",
          startTime: start,
          endTime: end,
          capacity: 4,
          bookedCount: 1,
          isActive: true,
        },
        {
          id: "slot-2",
          startTime: start,
          endTime: end,
          capacity: 4,
          bookedCount: 4,
          isActive: true,
        },
      ],
    });

    const detail = await service.findPublicById(SERVICE_ID);
    expect(detail.upcomingSchedules).toEqual([
      expect.objectContaining({
        id: "slot-1",
        remainingSeats: 3,
        availability: "OPEN",
      }),
      expect.objectContaining({
        id: "slot-2",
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
});
