import { jest } from "@jest/globals";
import { ConflictException, NotFoundException } from "@nestjs/common";
import { Role } from "@prisma/client";
import type { PrismaService } from "../../common/prisma/prisma.service";
import { UsersService } from "./users.service";

interface MockPrisma {
  user: {
    findMany: jest.Mock<(...args: unknown[]) => Promise<unknown[]>>;
    count: jest.Mock<(...args: unknown[]) => Promise<number>>;
    findUnique: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    update: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
  refreshToken: {
    updateMany: jest.Mock<(...args: unknown[]) => Promise<{ count: number }>>;
  };
  $queryRaw: jest.Mock<(...args: unknown[]) => Promise<Array<{ id: string }>>>;
  $transaction: jest.Mock<
    (fn: (tx: MockPrisma) => Promise<unknown>) => Promise<unknown>
  >;
}

const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const ADMIN_2_ID = "22222222-2222-4222-8222-222222222222";
const STAFF_ID = "33333333-3333-4333-8333-333333333333";

function createMockPrisma(): MockPrisma {
  const mock: MockPrisma = {
    user: {
      findMany: jest.fn(async () => []),
      count: jest.fn(async () => 0),
      findUnique: jest.fn(async () => null),
      update: jest.fn(async () => null),
    },
    refreshToken: {
      updateMany: jest.fn(async () => ({ count: 0 })),
    },
    $queryRaw: jest.fn(async () => [{ id: ADMIN_ID }]),
    $transaction: jest.fn(async (fn) => fn(mock)),
  };
  return mock;
}

describe("UsersService", () => {
  let mockPrisma: MockPrisma;
  let service: UsersService;

  beforeEach(() => {
    mockPrisma = createMockPrisma();
    service = new UsersService(mockPrisma as unknown as PrismaService);
  });

  describe("listUsers", () => {
    it("applies default page=1, limit=10, deterministic ordering, explicit select without passwordHash, and returns totalPages=0 when empty", async () => {
      mockPrisma.user.findMany.mockResolvedValueOnce([]);
      mockPrisma.user.count.mockResolvedValueOnce(0);

      const result = await service.listUsers({
        page: undefined as unknown as number,
        limit: undefined as unknown as number,
      });

      expect(result).toEqual({
        data: [],
        meta: {
          total: 0,
          page: 1,
          limit: 10,
          totalPages: 0,
        },
      });
      expect(mockPrisma.user.findMany).toHaveBeenCalledWith({
        where: {},
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: 0,
        take: 10,
      });
      expect(mockPrisma.user.count).toHaveBeenCalledWith({ where: {} });
    });

    it("applies role and isActive filters, pagination skip/take, and computes ceiling totalPages", async () => {
      const now = new Date("2026-12-03T00:00:00.000Z");
      const users = [
        {
          id: STAFF_ID,
          email: "staff@booking.local",
          fullName: "Booking Staff",
          role: Role.STAFF,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        },
      ];
      mockPrisma.user.findMany.mockResolvedValueOnce(users);
      mockPrisma.user.count.mockResolvedValueOnce(21);

      const result = await service.listUsers({
        role: Role.STAFF,
        isActive: true,
        page: 2,
        limit: 10,
      });

      expect(mockPrisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { role: Role.STAFF, isActive: true },
          skip: 10,
          take: 10,
        }),
      );
      expect(mockPrisma.user.count).toHaveBeenCalledWith({
        where: { role: Role.STAFF, isActive: true },
      });
      expect(result).toEqual({
        data: users,
        meta: {
          total: 21,
          page: 2,
          limit: 10,
          totalPages: 3,
        },
      });
    });
  });

  describe("updateUserRole", () => {
    it("locks active admins with FOR NO KEY UPDATE before target lookup and promotes STAFF to ADMIN", async () => {
      const updatedUser = {
        id: STAFF_ID,
        email: "staff@booking.local",
        fullName: "Booking Staff",
        role: Role.ADMIN,
        isActive: true,
      };
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ id: ADMIN_ID }]);
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        ...updatedUser,
        role: Role.STAFF,
      });
      mockPrisma.user.update.mockResolvedValueOnce(updatedUser);

      const result = await service.updateUserRole(STAFF_ID.toUpperCase(), {
        role: Role.ADMIN,
      });

      expect(result).toEqual(updatedUser);
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);

      const [sqlStrings] = mockPrisma.$queryRaw.mock.calls[0] as [
        TemplateStringsArray,
      ];
      expect(sqlStrings.join("")).toBe(
        `SELECT id FROM users WHERE role = 'ADMIN'::"Role" AND is_active = true ORDER BY id FOR NO KEY UPDATE`,
      );
      expect(mockPrisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        mockPrisma.user.findUnique.mock.invocationCallOrder[0],
      );
      expect(mockPrisma.user.update).toHaveBeenCalledWith({
        where: { id: STAFF_ID },
        data: { role: Role.ADMIN },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          isActive: true,
        },
      });
    });

    it("throws 404 USER_NOT_FOUND when target user does not exist", async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ id: ADMIN_ID }]);
      mockPrisma.user.findUnique.mockResolvedValueOnce(null);

      await expect(
        service.updateUserRole(STAFF_ID, { role: Role.CUSTOMER }),
      ).rejects.toThrow(NotFoundException);

      mockPrisma.$queryRaw.mockResolvedValueOnce([{ id: ADMIN_ID }]);
      mockPrisma.user.findUnique.mockResolvedValueOnce(null);
      await expect(
        service.updateUserRole(STAFF_ID, { role: Role.CUSTOMER }),
      ).rejects.toMatchObject({
        status: 404,
        response: { code: "USER_NOT_FOUND" },
      });
    });

    it("throws 409 LAST_ACTIVE_ADMIN when demoting the sole active admin", async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ id: ADMIN_ID }]);
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: ADMIN_ID,
        email: "admin@booking.local",
        fullName: "System Admin",
        role: Role.ADMIN,
        isActive: true,
      });

      await expect(
        service.updateUserRole(ADMIN_ID.toUpperCase(), { role: Role.STAFF }),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: "LAST_ACTIVE_ADMIN" },
      });
      expect(mockPrisma.user.update).not.toHaveBeenCalled();

      // Already-inactive ADMIN can be demoted even when only one active ADMIN exists.
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ id: ADMIN_ID }]);
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: ADMIN_2_ID,
        email: "inactive-admin@booking.local",
        fullName: "Inactive Admin",
        role: Role.ADMIN,
        isActive: false,
      });
      const demotedInactive = {
        id: ADMIN_2_ID,
        email: "inactive-admin@booking.local",
        fullName: "Inactive Admin",
        role: Role.CUSTOMER,
        isActive: false,
      };
      mockPrisma.user.update.mockResolvedValueOnce(demotedInactive);

      await expect(
        service.updateUserRole(ADMIN_2_ID, { role: Role.CUSTOMER }),
      ).resolves.toEqual(demotedInactive);
    });

    it("allows demoting an active admin when another active admin exists and allows idempotent ADMIN role assignment on sole admin", async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([
        { id: ADMIN_ID },
        { id: ADMIN_2_ID },
      ]);
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: ADMIN_2_ID,
        email: "admin2@booking.local",
        fullName: "Second Admin",
        role: Role.ADMIN,
        isActive: true,
      });
      const demoted = {
        id: ADMIN_2_ID,
        email: "admin2@booking.local",
        fullName: "Second Admin",
        role: Role.STAFF,
        isActive: true,
      };
      mockPrisma.user.update.mockResolvedValueOnce(demoted);

      await expect(
        service.updateUserRole(ADMIN_2_ID, { role: Role.STAFF }),
      ).resolves.toEqual(demoted);

      const soleAdmin = {
        id: ADMIN_ID,
        email: "admin@booking.local",
        fullName: "System Admin",
        role: Role.ADMIN,
        isActive: true,
      };
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ id: ADMIN_ID }]);
      mockPrisma.user.findUnique.mockResolvedValueOnce(soleAdmin);
      mockPrisma.user.update.mockResolvedValueOnce(soleAdmin);

      await expect(
        service.updateUserRole(ADMIN_ID, { role: Role.ADMIN }),
      ).resolves.toEqual(soleAdmin);
    });
  });

  describe("updateUserStatus", () => {
    it("blocks self-deactivation with 409 SELF_DEACTIVATION_FORBIDDEN even with uppercase self-UUID", async () => {
      await expect(
        service.updateUserStatus(
          ADMIN_ID.toUpperCase(),
          { isActive: false },
          ADMIN_ID,
        ),
      ).rejects.toThrow(ConflictException);

      await expect(
        service.updateUserStatus(
          ADMIN_ID.toUpperCase(),
          { isActive: false },
          ADMIN_ID,
        ),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: "SELF_DEACTIVATION_FORBIDDEN" },
      });
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it("blocks deactivating the last active admin when triggered by another actor", async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ id: ADMIN_ID }]);
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: ADMIN_ID,
        email: "admin@booking.local",
        fullName: "System Admin",
        role: Role.ADMIN,
        isActive: true,
      });

      await expect(
        service.updateUserStatus(
          ADMIN_ID.toUpperCase(),
          { isActive: false },
          ADMIN_2_ID,
        ),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: "LAST_ACTIVE_ADMIN" },
      });
      expect(mockPrisma.user.update).not.toHaveBeenCalled();
      expect(mockPrisma.refreshToken.updateMany).not.toHaveBeenCalled();

      // Deactivating an already-inactive ADMIN succeeds when only one active ADMIN exists.
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ id: ADMIN_ID }]);
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: ADMIN_2_ID,
        email: "inactive-admin@booking.local",
        fullName: "Inactive Admin",
        role: Role.ADMIN,
        isActive: false,
      });
      mockPrisma.user.update.mockResolvedValueOnce({
        id: ADMIN_2_ID,
        email: "inactive-admin@booking.local",
        fullName: "Inactive Admin",
        role: Role.ADMIN,
        isActive: false,
      });

      await expect(
        service.updateUserStatus(ADMIN_2_ID, { isActive: false }, ADMIN_ID),
      ).resolves.toMatchObject({ id: ADMIN_2_ID, isActive: false });
    });

    it("throws 404 USER_NOT_FOUND when target user does not exist", async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ id: ADMIN_ID }]);
      mockPrisma.user.findUnique.mockResolvedValueOnce(null);

      await expect(
        service.updateUserStatus(STAFF_ID, { isActive: false }, ADMIN_ID),
      ).rejects.toMatchObject({
        status: 404,
        response: { code: "USER_NOT_FOUND" },
      });
    });

    it("deactivates user and revokes all active refresh tokens atomically when isActive=false", async () => {
      const deactivated = {
        id: STAFF_ID,
        email: "staff@booking.local",
        fullName: "Booking Staff",
        role: Role.STAFF,
        isActive: false,
      };
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ id: ADMIN_ID }]);
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        ...deactivated,
        isActive: true,
      });
      mockPrisma.user.update.mockResolvedValueOnce(deactivated);
      mockPrisma.refreshToken.updateMany.mockResolvedValueOnce({ count: 2 });

      const result = await service.updateUserStatus(
        STAFF_ID,
        { isActive: false },
        ADMIN_ID,
      );

      expect(result).toEqual(deactivated);
      expect(mockPrisma.user.update).toHaveBeenCalledWith({
        where: { id: STAFF_ID },
        data: { isActive: false },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          isActive: true,
        },
      });
      expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: STAFF_ID, revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it("reactivates user without revoking refresh tokens when isActive=true", async () => {
      const reactivated = {
        id: STAFF_ID,
        email: "staff@booking.local",
        fullName: "Booking Staff",
        role: Role.STAFF,
        isActive: true,
      };
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ id: ADMIN_ID }]);
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        ...reactivated,
        isActive: false,
      });
      mockPrisma.user.update.mockResolvedValueOnce(reactivated);

      await expect(
        service.updateUserStatus(STAFF_ID, { isActive: true }, ADMIN_ID),
      ).resolves.toEqual(reactivated);

      // Self-reactivation (idempotent active status) and reactivating an inactive ADMIN are allowed.
      const soleAdmin = {
        id: ADMIN_ID,
        email: "admin@booking.local",
        fullName: "System Admin",
        role: Role.ADMIN,
        isActive: true,
      };
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ id: ADMIN_ID }]);
      mockPrisma.user.findUnique.mockResolvedValueOnce(soleAdmin);
      mockPrisma.user.update.mockResolvedValueOnce(soleAdmin);

      await expect(
        service.updateUserStatus(ADMIN_ID, { isActive: true }, ADMIN_ID),
      ).resolves.toEqual(soleAdmin);

      const reactivatedAdmin = {
        id: ADMIN_2_ID,
        email: "admin2@booking.local",
        fullName: "Second Admin",
        role: Role.ADMIN,
        isActive: true,
      };
      mockPrisma.$queryRaw.mockResolvedValueOnce([{ id: ADMIN_ID }]);
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        ...reactivatedAdmin,
        isActive: false,
      });
      mockPrisma.user.update.mockResolvedValueOnce(reactivatedAdmin);

      await expect(
        service.updateUserStatus(ADMIN_2_ID, { isActive: true }, ADMIN_ID),
      ).resolves.toEqual(reactivatedAdmin);
      expect(mockPrisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });
  });
});
