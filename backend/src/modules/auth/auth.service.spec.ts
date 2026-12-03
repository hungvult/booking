import { jest } from "@jest/globals";
import { ConflictException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { Prisma, Role } from "@prisma/client";
import bcrypt from "bcrypt";
import { createHash } from "node:crypto";
import type { EnvConfig } from "../../common/config/env.validation";
import type { PrismaService } from "../../common/prisma/prisma.service";
import { AuthService, REFRESH_TOKEN_COOKIE_PATH } from "./auth.service";

describe("AuthService", () => {
  const accessSecret = "service-test-access-secret-min-32-chars!";
  const refreshSecret = "service-test-refresh-secret-min-32-chars";
  const userId = "11111111-1111-4111-8111-111111111111";

  let jwtService: JwtService;
  let configValues: Record<string, unknown>;
  let configService: ConfigService<EnvConfig, true>;
  let mockPrisma: {
    user: {
      findUnique: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
      create: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    };
    refreshToken: {
      findUnique: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
      create: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
      updateMany: jest.Mock<(...args: unknown[]) => Promise<{ count: number }>>;
    };
    $queryRaw: jest.Mock<(...args: unknown[]) => Promise<unknown[]>>;
    $transaction: jest.Mock<
      (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown>
    >;
  };
  let service: AuthService;

  beforeEach(() => {
    jwtService = new JwtService();
    configValues = {
      JWT_ACCESS_SECRET: accessSecret,
      JWT_REFRESH_SECRET: refreshSecret,
      JWT_ACCESS_EXPIRES_IN: "15m",
      JWT_REFRESH_EXPIRES_IN: "7d",
      COOKIE_SECURE: false,
    };
    configService = {
      get: jest.fn((key: string) => configValues[key]),
    } as unknown as ConfigService<EnvConfig, true>;

    mockPrisma = {
      user: {
        findUnique: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
        create: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
      },
      refreshToken: {
        findUnique: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
        create: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
        updateMany: jest
          .fn<(...args: unknown[]) => Promise<{ count: number }>>()
          .mockResolvedValue({ count: 1 }),
      },
      $queryRaw: jest
        .fn<(...args: unknown[]) => Promise<unknown[]>>()
        .mockResolvedValue([]),
      $transaction: jest.fn(async (fn) => fn(mockPrisma)),
    };

    service = new AuthService(
      mockPrisma as unknown as PrismaService,
      jwtService,
      configService,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("cookie options", () => {
    it("reads COOKIE_SECURE from ConfigService and matches attributes across set and clear", () => {
      expect(service.getCookieOptions()).toEqual({
        httpOnly: true,
        secure: false,
        sameSite: "lax",
        path: REFRESH_TOKEN_COOKIE_PATH,
        maxAge: 7 * 86_400 * 1000,
      });

      configValues.COOKIE_SECURE = true;
      expect(service.getClearCookieOptions()).toEqual({
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        path: REFRESH_TOKEN_COOKIE_PATH,
      });
    });
  });

  describe("register", () => {
    it("hashes password with bcrypt cost 11 before transaction, creates CUSTOMER user + refresh hash, and returns auth payload", async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);
      mockPrisma.user.create.mockImplementation(async (rawArgs: unknown) => {
        const args = rawArgs as { data: Record<string, unknown> };
        return {
          id: userId,
          email: args.data.email,
          fullName: args.data.fullName,
          role: args.data.role,
        };
      });
      mockPrisma.refreshToken.create.mockResolvedValue({ id: "rt-1" });

      const result = await service.register({
        email: "  New.User@Booking.Local  ",
        password: "StrongPassword1!",
        fullName: "  New User  ",
      });

      const createCall = mockPrisma.user.create.mock.calls[0]?.[0] as {
        data: {
          email: string;
          passwordHash: string;
          fullName: string;
          role: Role;
        };
      };
      expect(createCall.data.email).toBe("new.user@booking.local");
      expect(createCall.data.fullName).toBe("New User");
      expect(createCall.data.role).toBe(Role.CUSTOMER);
      expect(bcrypt.getRounds(createCall.data.passwordHash)).toBe(11);
      await expect(
        bcrypt.compare("StrongPassword1!", createCall.data.passwordHash),
      ).resolves.toBe(true);
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);

      const expectedHash = createHash("sha256")
        .update(result.refreshToken)
        .digest("hex");
      expect(mockPrisma.refreshToken.create).toHaveBeenCalledWith({
        data: {
          userId,
          tokenHash: expectedHash,
          expiresAt: expect.any(Date),
        },
      });

      expect(result.response.user).toEqual({
        id: userId,
        email: "new.user@booking.local",
        fullName: "New User",
        role: Role.CUSTOMER,
        permissions: [
          "service:read",
          "provider:read",
          "schedule:read",
          "booking:create",
          "booking:read_own",
          "booking:cancel_own",
        ],
      });
      const decodedAccess = await jwtService.verifyAsync<
        Record<string, unknown>
      >(result.response.accessToken, {
        secret: accessSecret,
        algorithms: ["HS256"],
      });
      expect(decodedAccess).toMatchObject({
        sub: userId,
        email: "new.user@booking.local",
        role: Role.CUSTOMER,
        type: "access",
      });
    });

    it("throws 409 EMAIL_ALREADY_EXISTS when email already exists or Prisma P2002 occurs", async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce({ id: userId });
      await expect(
        service.register({
          email: "dup@booking.local",
          password: "StrongPassword1!",
          fullName: "Dup",
        }),
      ).rejects.toMatchObject({
        constructor: ConflictException,
        response: { code: "EMAIL_ALREADY_EXISTS" },
      });

      mockPrisma.user.findUnique.mockResolvedValueOnce(null);
      mockPrisma.user.create.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
          code: "P2002",
          clientVersion: "6.19.3",
        }),
      );
      await expect(
        service.register({
          email: "race@booking.local",
          password: "StrongPassword1!",
          fullName: "Race",
        }),
      ).rejects.toMatchObject({
        constructor: ConflictException,
        response: { code: "EMAIL_ALREADY_EXISTS" },
      });
    });

    it("does not misclassify refreshToken.create P2002 as EMAIL_ALREADY_EXISTS", async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(null);
      mockPrisma.user.create.mockResolvedValueOnce({
        id: userId,
        email: "rt-race@booking.local",
        fullName: "RT Race",
        role: Role.CUSTOMER,
      });
      mockPrisma.refreshToken.create.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError("Token hash collision", {
          code: "P2002",
          clientVersion: "6.19.3",
        }),
      );

      await expect(
        service.register({
          email: "rt-race@booking.local",
          password: "StrongPassword1!",
          fullName: "RT Race",
        }),
      ).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    });
  });

  describe("login", () => {
    it("runs dummy cost-11 bcrypt compare on missing user and rejects with 401 INVALID_CREDENTIALS", async () => {
      const compareSpy = jest.spyOn(bcrypt, "compare");
      mockPrisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.login({
          email: "missing@booking.local",
          password: "SomePassword1!",
        }),
      ).rejects.toMatchObject({
        constructor: UnauthorizedException,
        response: { code: "INVALID_CREDENTIALS" },
      });

      expect(compareSpy).toHaveBeenCalledTimes(1);
      const dummyHash = String(compareSpy.mock.calls[0]?.[1] ?? "");
      expect(dummyHash.startsWith("$2b$11$")).toBe(true);
      expect(dummyHash).toHaveLength(60);
    });

    it("checks password before isActive so wrong password on inactive account returns INVALID_CREDENTIALS", async () => {
      const passwordHash = await bcrypt.hash("CorrectPass1!", 11);
      mockPrisma.user.findUnique.mockResolvedValue({
        id: userId,
        email: "inactive@booking.local",
        fullName: "Inactive User",
        role: Role.CUSTOMER,
        passwordHash,
        isActive: false,
      });

      await expect(
        service.login({
          email: "inactive@booking.local",
          password: "WrongPassword!",
        }),
      ).rejects.toMatchObject({
        response: { code: "INVALID_CREDENTIALS" },
      });

      await expect(
        service.login({
          email: "inactive@booking.local",
          password: "CorrectPass1!",
        }),
      ).rejects.toMatchObject({
        response: { code: "USER_INACTIVE" },
      });
    });

    it("authenticates active user and persists refresh token hash", async () => {
      const passwordHash = await bcrypt.hash("ValidPass123!", 11);
      mockPrisma.user.findUnique.mockResolvedValue({
        id: userId,
        email: "staff@booking.local",
        fullName: "Staff One",
        role: Role.STAFF,
        passwordHash,
        isActive: true,
      });
      mockPrisma.$queryRaw.mockResolvedValueOnce([
        {
          id: userId,
          email: "staff@booking.local",
          fullName: "Staff One",
          role: Role.STAFF,
          isActive: true,
        },
      ]);

      const result = await service.login({
        email: "  Staff@Booking.Local ",
        password: "ValidPass123!",
      });

      expect(result.response.user).toMatchObject({
        id: userId,
        email: "staff@booking.local",
        fullName: "Staff One",
        role: Role.STAFF,
      });
      const [loginSqlStrings] = mockPrisma.$queryRaw.mock.calls[0] as [
        TemplateStringsArray,
      ];
      expect(loginSqlStrings.join(" ")).toContain("FOR SHARE");
      expect(mockPrisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        mockPrisma.refreshToken.create.mock.invocationCallOrder[0],
      );
      expect(mockPrisma.refreshToken.create).toHaveBeenCalledTimes(1);
    });

    it("rejects login with USER_INACTIVE if user is deactivated before transaction lock", async () => {
      const passwordHash = await bcrypt.hash("ValidPass123!", 11);
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: userId,
        email: "staff@booking.local",
        fullName: "Staff One",
        role: Role.STAFF,
        passwordHash,
        isActive: true,
      });
      mockPrisma.$queryRaw.mockResolvedValueOnce([
        {
          id: userId,
          email: "staff@booking.local",
          fullName: "Staff One",
          role: Role.STAFF,
          isActive: false,
        },
      ]);

      await expect(
        service.login({
          email: "staff@booking.local",
          password: "ValidPass123!",
        }),
      ).rejects.toMatchObject({
        response: { code: "USER_INACTIVE" },
      });
      expect(mockPrisma.refreshToken.create).not.toHaveBeenCalled();
    });
  });

  describe("refresh", () => {
    it("rejects missing, non-refresh, expired, or non-UUID-jti tokens", async () => {
      await expect(service.refresh(undefined)).rejects.toMatchObject({
        response: { code: "REFRESH_TOKEN_MISSING" },
      });

      const wrongTypeToken = await jwtService.signAsync(
        { sub: userId, email: "x@y.z", role: Role.CUSTOMER, type: "access" },
        { secret: refreshSecret, algorithm: "HS256", expiresIn: 60 },
      );
      await expect(service.refresh(wrongTypeToken)).rejects.toMatchObject({
        response: { code: "REFRESH_TOKEN_INVALID" },
      });

      const badJtiToken = await jwtService.signAsync(
        { sub: userId, jti: "not-a-uuid", type: "refresh" },
        { secret: refreshSecret, algorithm: "HS256", expiresIn: 60 },
      );
      await expect(service.refresh(badJtiToken)).rejects.toMatchObject({
        response: { code: "REFRESH_TOKEN_INVALID" },
      });

      const expiredToken = await jwtService.signAsync(
        {
          sub: userId,
          jti: "33333333-3333-4333-8333-333333333333",
          type: "refresh",
        },
        { secret: refreshSecret, algorithm: "HS256", expiresIn: -10 },
      );
      await expect(service.refresh(expiredToken)).rejects.toMatchObject({
        response: { code: "REFRESH_TOKEN_INVALID" },
      });
    });

    it("resolves $transaction cleanly after revoking all user sessions on token reuse and concurrent race before throwing 401", async () => {
      const validJwt = await jwtService.signAsync(
        {
          sub: userId,
          jti: "33333333-3333-4333-8333-333333333333",
          type: "refresh",
        },
        { secret: refreshSecret, algorithm: "HS256", expiresIn: 300 },
      );

      mockPrisma.$queryRaw.mockResolvedValueOnce([
        {
          id: userId,
          email: "u@booking.local",
          fullName: "User One",
          role: Role.CUSTOMER,
          isActive: true,
        },
      ]);
      mockPrisma.refreshToken.findUnique.mockResolvedValueOnce({
        id: "rt-reused",
        userId,
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: new Date(Date.now() - 1_000),
      });

      await expect(service.refresh(validJwt)).rejects.toMatchObject({
        response: { code: "REFRESH_TOKEN_INVALID" },
      });
      await expect(
        mockPrisma.$transaction.mock.results[0]?.value,
      ).resolves.toEqual({ status: "REUSED" });
      expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId, revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });

      mockPrisma.$queryRaw.mockResolvedValueOnce([
        {
          id: userId,
          email: "u@booking.local",
          fullName: "User One",
          role: Role.CUSTOMER,
          isActive: true,
        },
      ]);
      mockPrisma.refreshToken.findUnique.mockResolvedValueOnce({
        id: "rt-race",
        userId,
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
      });
      mockPrisma.refreshToken.updateMany
        .mockResolvedValueOnce({ count: 0 })
        .mockResolvedValueOnce({ count: 1 });

      await expect(service.refresh(validJwt)).rejects.toMatchObject({
        response: { code: "REFRESH_TOKEN_INVALID" },
      });
      await expect(
        mockPrisma.$transaction.mock.results[1]?.value,
      ).resolves.toEqual({ status: "REUSED" });
      expect(mockPrisma.refreshToken.updateMany).toHaveBeenLastCalledWith({
        where: { userId, revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it("returns INVALID on missing/owner-mismatched token and revokes only single EXPIRED token row", async () => {
      const validJwt = await jwtService.signAsync(
        {
          sub: userId,
          jti: "55555555-5555-4555-8555-555555555555",
          type: "refresh",
        },
        { secret: refreshSecret, algorithm: "HS256", expiresIn: 300 },
      );

      mockPrisma.refreshToken.findUnique.mockResolvedValueOnce(null);
      await expect(service.refresh(validJwt)).rejects.toMatchObject({
        response: { code: "REFRESH_TOKEN_INVALID" },
      });
      await expect(
        mockPrisma.$transaction.mock.results[0]?.value,
      ).resolves.toEqual({ status: "INVALID" });
      expect(mockPrisma.refreshToken.updateMany).not.toHaveBeenCalled();

      mockPrisma.refreshToken.findUnique.mockResolvedValueOnce({
        id: "rt-other-owner",
        userId: "99999999-9999-4999-8999-999999999999",
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
        user: {
          id: "99999999-9999-4999-8999-999999999999",
          email: "other@booking.local",
          role: Role.CUSTOMER,
          isActive: true,
        },
      });
      await expect(service.refresh(validJwt)).rejects.toMatchObject({
        response: { code: "REFRESH_TOKEN_INVALID" },
      });
      await expect(
        mockPrisma.$transaction.mock.results[1]?.value,
      ).resolves.toEqual({ status: "INVALID" });
      expect(mockPrisma.refreshToken.updateMany).not.toHaveBeenCalled();

      mockPrisma.$queryRaw.mockResolvedValueOnce([
        {
          id: userId,
          email: "u@booking.local",
          fullName: "User One",
          role: Role.CUSTOMER,
          isActive: true,
        },
      ]);
      mockPrisma.refreshToken.findUnique.mockResolvedValueOnce({
        id: "rt-expired",
        userId,
        expiresAt: new Date(Date.now() - 1_000),
        revokedAt: null,
      });
      await expect(service.refresh(validJwt)).rejects.toMatchObject({
        response: { code: "REFRESH_TOKEN_INVALID" },
      });
      await expect(
        mockPrisma.$transaction.mock.results[2]?.value,
      ).resolves.toEqual({ status: "EXPIRED" });
      expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledTimes(1);
      expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { id: "rt-expired", revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it("revokes sessions on inactive user and performs atomic rotation on valid active session", async () => {
      const refreshJwt = await jwtService.signAsync(
        {
          sub: userId,
          jti: "44444444-4444-4444-8444-444444444444",
          type: "refresh",
        },
        { secret: refreshSecret, algorithm: "HS256", expiresIn: 300 },
      );

      mockPrisma.$queryRaw.mockResolvedValueOnce([
        {
          id: userId,
          email: "u@booking.local",
          fullName: "User One",
          role: Role.CUSTOMER,
          isActive: false,
        },
      ]);
      mockPrisma.refreshToken.findUnique.mockResolvedValueOnce({
        id: "rt-inactive",
        userId,
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
      });

      await expect(service.refresh(refreshJwt)).rejects.toMatchObject({
        response: { code: "REFRESH_TOKEN_INVALID" },
      });
      await expect(
        mockPrisma.$transaction.mock.results[0]?.value,
      ).resolves.toEqual({ status: "INACTIVE" });

      mockPrisma.$queryRaw.mockResolvedValueOnce([
        {
          id: userId,
          email: "u@booking.local",
          fullName: "User One",
          role: Role.ADMIN,
          isActive: true,
        },
      ]);
      mockPrisma.refreshToken.findUnique.mockResolvedValueOnce({
        id: "rt-active",
        userId,
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
      });
      mockPrisma.refreshToken.updateMany.mockResolvedValueOnce({ count: 1 });

      const rotated = await service.refresh(refreshJwt);
      expect(rotated.refreshToken).not.toBe(refreshJwt);
      expect(mockPrisma.$queryRaw.mock.invocationCallOrder.at(-1)).toBeLessThan(
        mockPrisma.refreshToken.findUnique.mock.invocationCallOrder.at(-1)!,
      );
      expect(mockPrisma.refreshToken.updateMany).toHaveBeenLastCalledWith({
        where: { id: "rt-active", revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
      expect(mockPrisma.refreshToken.create).toHaveBeenCalledTimes(1);
    });
  });

  describe("logout", () => {
    it("revokes only matching active token scoped to userId and ignores absent cookie", async () => {
      await service.logout(userId, undefined);
      expect(mockPrisma.refreshToken.updateMany).not.toHaveBeenCalled();

      await service.logout(userId, "raw-refresh-token");
      expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: {
          userId,
          tokenHash: createHash("sha256")
            .update("raw-refresh-token")
            .digest("hex"),
          revokedAt: null,
        },
        data: { revokedAt: expect.any(Date) },
      });
    });
  });
});
