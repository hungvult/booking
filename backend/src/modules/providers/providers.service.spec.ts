import { jest } from "@jest/globals";
import { ConflictException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { PrismaService } from "../../common/prisma/prisma.service";
import { ProvidersService } from "./providers.service";

interface MockProviderPrisma {
  provider: {
    findMany: jest.Mock<(...args: unknown[]) => Promise<unknown[]>>;
    count: jest.Mock<(...args: unknown[]) => Promise<number>>;
    findFirst: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    findUnique: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    create: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    update: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
}

const PROVIDER_ID = "22222222-2222-4222-8222-222222222222";

function createMockPrisma(): MockProviderPrisma {
  return {
    provider: {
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

describe("ProvidersService", () => {
  let mockPrisma: MockProviderPrisma;
  let service: ProvidersService;

  beforeEach(() => {
    mockPrisma = createMockPrisma();
    service = new ProvidersService(mockPrisma as unknown as PrismaService);
  });

  it("filters public reads to active providers and supports search", async () => {
    mockPrisma.provider.findMany.mockResolvedValueOnce([
      {
        id: PROVIDER_ID,
        name: "Central Fitness Pavilion",
        address: "12 Nguyen Hue",
        phone: null,
        isActive: true,
      },
    ]);
    mockPrisma.provider.count.mockResolvedValueOnce(1);

    const result = await service.listPublic({
      page: 1,
      limit: 10,
      search: "fitness",
    });

    expect(result.meta.total).toBe(1);
    expect(mockPrisma.provider.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ isActive: true }),
      }),
    );
  });

  it("lists all providers in manage mode and throws 404 for inactive/missing public lookups", async () => {
    await service.listManage({ page: 1, limit: 10, isActive: false });
    expect(mockPrisma.provider.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { isActive: false } }),
    );

    mockPrisma.provider.findFirst.mockResolvedValueOnce(null);
    await expect(service.findPublicById(PROVIDER_ID)).rejects.toThrow(
      NotFoundException,
    );
  });

  it("creates providers and rejects duplicate names", async () => {
    mockPrisma.provider.create.mockResolvedValueOnce({
      id: PROVIDER_ID,
      name: "Metro Court Club",
      address: null,
      phone: null,
      isActive: true,
    });

    const created = await service.create({ name: "Metro Court Club" });
    expect(created.name).toBe("Metro Court Club");

    mockPrisma.provider.findFirst.mockResolvedValueOnce({ id: PROVIDER_ID });
    await expect(service.create({ name: "metro court club" })).rejects.toThrow(
      ConflictException,
    );

    mockPrisma.provider.findFirst.mockResolvedValueOnce(null);
    mockPrisma.provider.create.mockRejectedValueOnce(makePrismaUniqueError());
    await expect(service.create({ name: "Metro Court Club" })).rejects.toThrow(
      ConflictException,
    );
  });

  it("updates provider details and soft-deactivates providers", async () => {
    mockPrisma.provider.findUnique.mockResolvedValueOnce({ id: PROVIDER_ID });
    mockPrisma.provider.findFirst.mockResolvedValueOnce(null);
    mockPrisma.provider.update.mockResolvedValueOnce({
      id: PROVIDER_ID,
      name: "Metro Sports",
      address: "88 Vo Van Tan",
      phone: null,
      isActive: true,
    });

    const updated = await service.update(PROVIDER_ID, {
      name: "Metro Sports",
      address: "88 Vo Van Tan",
      phone: null,
    });
    expect(updated.name).toBe("Metro Sports");

    mockPrisma.provider.update.mockResolvedValueOnce({
      id: PROVIDER_ID,
      name: "Metro Sports",
      address: "88 Vo Van Tan",
      phone: null,
      isActive: false,
    });

    const toggled = await service.updateStatus(PROVIDER_ID, {
      isActive: false,
    });
    expect(toggled.isActive).toBe(false);

    mockPrisma.provider.update.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("missing", {
        code: "P2025",
        clientVersion: "6.19.3",
      }),
    );
    await expect(
      service.updateStatus(PROVIDER_ID, { isActive: true }),
    ).rejects.toThrow(NotFoundException);
  });
});
