import { jest } from "@jest/globals";
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { PrismaService } from "../../common/prisma/prisma.service";
import { CategoriesService } from "./categories.service";

interface MockCategoryPrisma {
  category: {
    findMany: jest.Mock<(...args: unknown[]) => Promise<unknown[]>>;
    count: jest.Mock<(...args: unknown[]) => Promise<number>>;
    findFirst: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    findUnique: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    create: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    update: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
}

const CAT_ID = "11111111-1111-4111-8111-111111111111";

function createMockPrisma(): MockCategoryPrisma {
  return {
    category: {
      findMany: jest.fn(async () => []),
      count: jest.fn(async () => 0),
      findFirst: jest.fn(async () => null),
      findUnique: jest.fn(async () => null),
      create: jest.fn(async () => null),
      update: jest.fn(async () => null),
    },
  };
}

function makePrismaUniqueError(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError("Unique constraint", {
    code: "P2002",
    clientVersion: "6.19.3",
  });
}

describe("CategoriesService", () => {
  let mockPrisma: MockCategoryPrisma;
  let service: CategoriesService;

  beforeEach(() => {
    mockPrisma = createMockPrisma();
    service = new CategoriesService(mockPrisma as unknown as PrismaService);
  });

  it("lists only active categories on public reads with search filtering", async () => {
    mockPrisma.category.findMany.mockResolvedValueOnce([
      { id: CAT_ID, name: "Wellness", slug: "wellness", isActive: true },
    ]);
    mockPrisma.category.count.mockResolvedValueOnce(1);

    const result = await service.listPublic({
      page: 1,
      limit: 10,
      search: "well",
    });

    expect(result.meta).toEqual({
      total: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
    });
    expect(mockPrisma.category.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ isActive: true }),
      }),
    );
  });

  it("lists all matching categories on manage reads including inactive filter", async () => {
    await service.listManage({
      page: 2,
      limit: 5,
      isActive: false,
    });

    expect(mockPrisma.category.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { isActive: false },
        skip: 5,
        take: 5,
      }),
    );
  });

  it("throws NotFoundException when findPublicById finds no active category", async () => {
    mockPrisma.category.findFirst.mockResolvedValueOnce(null);
    await expect(service.findPublicById(CAT_ID)).rejects.toThrow(
      NotFoundException,
    );
  });

  it("creates categories with derived slugs and handles duplicate conflicts", async () => {
    mockPrisma.category.create.mockResolvedValueOnce({
      id: CAT_ID,
      name: "Gym theo buổi",
      slug: "gym-theo-buoi",
      isActive: true,
    });

    const created = await service.create({ name: "Gym theo buổi" });
    expect(created.slug).toBe("gym-theo-buoi");

    await expect(service.create({ name: "---" })).rejects.toThrow(
      BadRequestException,
    );

    mockPrisma.category.findFirst.mockResolvedValueOnce({ id: CAT_ID });
    await expect(service.create({ name: "Gym theo buổi" })).rejects.toThrow(
      ConflictException,
    );

    mockPrisma.category.findFirst.mockResolvedValueOnce(null);
    mockPrisma.category.create.mockRejectedValueOnce(makePrismaUniqueError());
    await expect(service.create({ name: "Gym theo buổi" })).rejects.toThrow(
      ConflictException,
    );
  });

  it("updates name + derived slug and soft-deactivates categories", async () => {
    mockPrisma.category.findUnique.mockResolvedValueOnce({ id: CAT_ID });
    mockPrisma.category.findFirst.mockResolvedValueOnce(null);
    mockPrisma.category.update.mockResolvedValueOnce({
      id: CAT_ID,
      name: "Outdoor Sports",
      slug: "outdoor-sports",
      isActive: true,
    });

    const updated = await service.update(CAT_ID.toUpperCase(), {
      name: "Outdoor Sports",
    });
    expect(updated.slug).toBe("outdoor-sports");

    mockPrisma.category.findUnique.mockResolvedValueOnce(null);
    await expect(service.update(CAT_ID, { name: "Missing" })).rejects.toThrow(
      NotFoundException,
    );

    mockPrisma.category.update.mockResolvedValueOnce({
      id: CAT_ID,
      name: "Outdoor Sports",
      slug: "outdoor-sports",
      isActive: false,
    });
    const deactivated = await service.updateStatus(CAT_ID, { isActive: false });
    expect(deactivated.isActive).toBe(false);

    mockPrisma.category.update.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("missing", {
        code: "P2025",
        clientVersion: "6.19.3",
      }),
    );
    await expect(
      service.updateStatus(CAT_ID, { isActive: true }),
    ).rejects.toThrow(NotFoundException);
  });
});
