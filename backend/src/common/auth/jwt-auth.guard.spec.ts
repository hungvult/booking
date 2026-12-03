import { jest } from "@jest/globals";
import {
  ExecutionContext,
  InternalServerErrorException,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import { Role } from "@prisma/client";
import type { EnvConfig } from "../config/env.validation";
import type { PrismaService } from "../prisma/prisma.service";
import { Public } from "./auth.decorators";
import type { AuthenticatedRequest } from "./auth.types";
import { JwtAuthGuard } from "./jwt-auth.guard";
import { ROLE_PERMISSIONS } from "./rbac.constants";

class HandlerHost {
  @Public()
  publicMethod(this: void): void {}

  protectedMethod(this: void): void {}
}

@Public()
class PublicClassHost {
  inheritedPublic(this: void): void {}
}

function createHttpExecutionContext(
  authorization: string | string[] | undefined,
  handler: (this: void, ...args: never[]) => void = HandlerHost.prototype
    .protectedMethod,
  controllerClass: new (...args: never[]) => unknown = HandlerHost,
) {
  const request = {
    headers: authorization === undefined ? {} : { authorization },
  } as unknown as AuthenticatedRequest;

  const context = {
    getHandler: () => handler,
    getClass: () => controllerClass,
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;

  return { context, request };
}

describe("JwtAuthGuard", () => {
  const secret = "unit-test-access-secret-value-at-least-32-chars";
  const userId = "11111111-1111-4111-8111-111111111111";
  let reflector: Reflector;
  let verifyAsync: jest.Mock<JwtService["verifyAsync"]>;
  let configGet: jest.Mock;
  let findUnique: jest.Mock;
  let guard: JwtAuthGuard;

  beforeEach(() => {
    reflector = new Reflector();
    verifyAsync = jest.fn<JwtService["verifyAsync"]>();
    configGet = jest.fn().mockReturnValue(secret);
    findUnique = jest.fn();

    guard = new JwtAuthGuard(
      reflector,
      { verifyAsync } as unknown as JwtService,
      { get: configGet } as unknown as ConfigService<EnvConfig, true>,
      { user: { findUnique } } as unknown as PrismaService,
    );
  });

  it("bypasses auth on @Public() handler or class without touching JwtService, ConfigService, or Prisma", async () => {
    const handlerCtx = createHttpExecutionContext(
      undefined,
      HandlerHost.prototype.publicMethod,
      HandlerHost,
    );
    await expect(guard.canActivate(handlerCtx.context)).resolves.toBe(true);

    const classCtx = createHttpExecutionContext(
      undefined,
      PublicClassHost.prototype.inheritedPublic,
      PublicClassHost,
    );
    await expect(guard.canActivate(classCtx.context)).resolves.toBe(true);

    expect(configGet).not.toHaveBeenCalled();
    expect(verifyAsync).not.toHaveBeenCalled();
    expect(findUnique).not.toHaveBeenCalled();
  });

  it.each([
    undefined,
    "",
    "Basic abc",
    "Bearer",
    "Bearer   ",
    "Bearer tok1 tok2",
  ])(
    "rejects missing or malformed Authorization header %j with 401 UNAUTHORIZED",
    async (header) => {
      const { context } = createHttpExecutionContext(header);

      await expect(guard.canActivate(context)).rejects.toMatchObject({
        constructor: UnauthorizedException,
        response: {
          code: "UNAUTHORIZED",
          message: "Authentication required",
        },
      });
      expect(verifyAsync).not.toHaveBeenCalled();
    },
  );

  it.each([undefined, "", "   "])(
    "fails closed with uncontracted InternalServerErrorException when JWT_ACCESS_SECRET is %j",
    async (missingSecret) => {
      configGet.mockReturnValue(missingSecret);
      const { context } = createHttpExecutionContext("Bearer some.jwt.token");

      let caught: unknown;
      try {
        await guard.canActivate(context);
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(InternalServerErrorException);
      const response = (caught as InternalServerErrorException).getResponse();
      expect(typeof response === "object" && "code" in response).toBe(false);
    },
  );

  it.each([
    ["non-object payload", "string-payload"],
    ["null payload", null],
    [
      "refresh token type",
      { sub: userId, email: "a@b.local", role: Role.CUSTOMER, type: "refresh" },
    ],
    [
      "non-UUID sub",
      {
        sub: "not-a-uuid",
        email: "a@b.local",
        role: Role.CUSTOMER,
        type: "access",
      },
    ],
    [
      "numeric sub",
      { sub: 123, email: "a@b.local", role: Role.CUSTOMER, type: "access" },
    ],
  ])(
    "rejects invalid payload (%s) with 401 INVALID_TOKEN before hitting Prisma",
    async (_label, payload) => {
      verifyAsync.mockResolvedValue(payload as never);
      const { context } = createHttpExecutionContext("Bearer valid.shape.jwt");

      await expect(guard.canActivate(context)).rejects.toMatchObject({
        constructor: UnauthorizedException,
        response: {
          code: "INVALID_TOKEN",
          message: "Invalid or expired access token",
        },
      });
      expect(findUnique).not.toHaveBeenCalled();
    },
  );

  it("returns identical generic 401 INVALID_TOKEN when DB user is missing or inactive", async () => {
    verifyAsync.mockResolvedValue({
      sub: userId,
      email: "user@booking.local",
      role: Role.CUSTOMER,
      type: "access",
    });

    (findUnique as jest.Mock<() => Promise<unknown>>).mockResolvedValueOnce(
      null,
    );
    await expect(
      guard.canActivate(createHttpExecutionContext("Bearer token-1").context),
    ).rejects.toMatchObject({
      response: {
        code: "INVALID_TOKEN",
        message: "Invalid or expired access token",
      },
    });

    (findUnique as jest.Mock<() => Promise<unknown>>).mockResolvedValueOnce({
      id: userId,
      email: "user@booking.local",
      role: Role.CUSTOMER,
      isActive: false,
    });
    await expect(
      guard.canActivate(createHttpExecutionContext("Bearer token-2").context),
    ).rejects.toMatchObject({
      response: {
        code: "INVALID_TOKEN",
        message: "Invalid or expired access token",
      },
    });
  });

  it("verifies real @nestjs/jwt tokens under ESM (accepts HS256, rejects HS384 and expired) and populates request.user", async () => {
    const realJwtService = new JwtService();
    const realFindUnique = jest.fn<() => Promise<unknown>>().mockResolvedValue({
      id: userId,
      email: "staff@booking.local",
      fullName: "Staff Admin",
      role: Role.ADMIN,
      isActive: true,
    });
    const realGuard = new JwtAuthGuard(
      reflector,
      realJwtService,
      { get: configGet } as unknown as ConfigService<EnvConfig, true>,
      { user: { findUnique: realFindUnique } } as unknown as PrismaService,
    );

    const hs256Token = await realJwtService.signAsync(
      {
        sub: userId,
        email: "staff@booking.local",
        role: Role.STAFF,
        type: "access",
      },
      { secret, algorithm: "HS256", expiresIn: "15m" },
    );
    const { context, request } = createHttpExecutionContext(
      `bearer ${hs256Token}`,
    );

    await expect(realGuard.canActivate(context)).resolves.toBe(true);
    expect(realFindUnique).toHaveBeenCalledWith({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        isActive: true,
      },
    });
    expect(request.user).toEqual({
      id: userId,
      email: "staff@booking.local",
      fullName: "Staff Admin",
      role: Role.ADMIN,
      permissions: ROLE_PERMISSIONS[Role.ADMIN],
    });

    const hs384Token = await realJwtService.signAsync(
      { sub: userId, email: "x@y.z", role: Role.CUSTOMER, type: "access" },
      { secret, algorithm: "HS384", expiresIn: "15m" },
    );
    await expect(
      realGuard.canActivate(
        createHttpExecutionContext(`Bearer ${hs384Token}`).context,
      ),
    ).rejects.toMatchObject({
      response: {
        code: "INVALID_TOKEN",
        message: "Invalid or expired access token",
      },
    });

    const expiredToken = await realJwtService.signAsync(
      { sub: userId, email: "x@y.z", role: Role.CUSTOMER, type: "access" },
      { secret, algorithm: "HS256", expiresIn: "-10s" },
    );
    await expect(
      realGuard.canActivate(
        createHttpExecutionContext(`Bearer ${expiredToken}`).context,
      ),
    ).rejects.toMatchObject({
      response: {
        code: "INVALID_TOKEN",
        message: "Invalid or expired access token",
      },
    });
  });
});
