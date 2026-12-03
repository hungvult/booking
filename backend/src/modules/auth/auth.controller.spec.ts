import { jest } from "@jest/globals";
import { HttpStatus, UnauthorizedException } from "@nestjs/common";
import { HTTP_CODE_METADATA } from "@nestjs/common/constants";
import { Reflector } from "@nestjs/core";
import { Role } from "@prisma/client";
import type { CookieOptions, Request, Response } from "express";
import { IS_PUBLIC_KEY } from "../../common/auth/auth.decorators";
import type { AuthenticatedUser } from "../../common/auth/auth.types";
import { ROLE_PERMISSIONS } from "../../common/auth/rbac.constants";
import { AuthController } from "./auth.controller";
import { AuthService, REFRESH_TOKEN_COOKIE_NAME } from "./auth.service";

describe("AuthController", () => {
  const user: AuthenticatedUser = {
    id: "11111111-1111-4111-8111-111111111111",
    email: "customer@booking.local",
    fullName: "Customer User",
    role: Role.CUSTOMER,
    permissions: ROLE_PERMISSIONS[Role.CUSTOMER],
  };

  const setCookieOptions: CookieOptions = {
    httpOnly: true,
    secure: false,
    sameSite: "lax",
    path: "/api/v1/auth",
    maxAge: 604_800_000,
  };
  const clearCookieOptions: CookieOptions = {
    httpOnly: true,
    secure: false,
    sameSite: "lax",
    path: "/api/v1/auth",
  };

  let authService: {
    register: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    login: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    refresh: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    logout: jest.Mock<(...args: unknown[]) => Promise<void>>;
    getCookieOptions: jest.Mock<() => CookieOptions>;
    getClearCookieOptions: jest.Mock<() => CookieOptions>;
  };
  let controller: AuthController;
  let res: {
    cookie: jest.Mock;
    clearCookie: jest.Mock;
  };

  beforeEach(() => {
    authService = {
      register: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
      login: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
      refresh: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
      logout: jest.fn<(...args: unknown[]) => Promise<void>>(),
      getCookieOptions: jest.fn(() => setCookieOptions),
      getClearCookieOptions: jest.fn(() => clearCookieOptions),
    };
    controller = new AuthController(authService as unknown as AuthService);
    res = {
      cookie: jest.fn(),
      clearCookie: jest.fn(),
    };
  });

  it("applies expected @Public() and @HttpCode() route metadata", () => {
    const reflector = new Reflector();
    const getHandler = (
      methodName: keyof AuthController,
    ): ((...args: never[]) => unknown) => {
      const descriptor = Object.getOwnPropertyDescriptor(
        AuthController.prototype,
        methodName,
      );
      if (!descriptor || typeof descriptor.value !== "function") {
        throw new Error(`Missing handler ${methodName}`);
      }
      return descriptor.value as (...args: never[]) => unknown;
    };

    expect(reflector.get<boolean>(IS_PUBLIC_KEY, getHandler("register"))).toBe(
      true,
    );
    expect(reflector.get<boolean>(IS_PUBLIC_KEY, getHandler("login"))).toBe(
      true,
    );
    expect(reflector.get<boolean>(IS_PUBLIC_KEY, getHandler("refresh"))).toBe(
      true,
    );
    expect(
      reflector.get<boolean>(IS_PUBLIC_KEY, getHandler("logout")),
    ).toBeUndefined();
    expect(
      reflector.get<boolean>(IS_PUBLIC_KEY, getHandler("me")),
    ).toBeUndefined();

    expect(reflector.get<number>(HTTP_CODE_METADATA, getHandler("login"))).toBe(
      HttpStatus.OK,
    );
    expect(
      reflector.get<number>(HTTP_CODE_METADATA, getHandler("refresh")),
    ).toBe(HttpStatus.OK);
    expect(
      reflector.get<number>(HTTP_CODE_METADATA, getHandler("logout")),
    ).toBe(HttpStatus.NO_CONTENT);
  });

  it("register sets refresh_token HttpOnly cookie and returns response body", async () => {
    const response = { user, accessToken: "access-jwt" };
    authService.register.mockResolvedValue({
      response,
      refreshToken: "refresh-jwt",
    });

    const result = await controller.register(
      {
        email: "customer@booking.local",
        password: "Password123!",
        fullName: "Customer User",
      },
      res as unknown as Response,
    );

    expect(res.cookie).toHaveBeenCalledWith(
      REFRESH_TOKEN_COOKIE_NAME,
      "refresh-jwt",
      setCookieOptions,
    );
    expect(result).toEqual(response);
  });

  it("login sets refresh_token HttpOnly cookie and returns response body", async () => {
    const response = { user, accessToken: "access-jwt" };
    authService.login.mockResolvedValue({
      response,
      refreshToken: "refresh-jwt",
    });

    const result = await controller.login(
      { email: "customer@booking.local", password: "Password123!" },
      res as unknown as Response,
    );

    expect(res.cookie).toHaveBeenCalledWith(
      REFRESH_TOKEN_COOKIE_NAME,
      "refresh-jwt",
      setCookieOptions,
    );
    expect(result).toEqual(response);
  });

  it("refresh rotates cookie on success and clears stale cookie on UnauthorizedException", async () => {
    authService.refresh.mockResolvedValueOnce({
      response: { accessToken: "new-access" },
      refreshToken: "new-refresh",
    });

    const ok = await controller.refresh(
      { cookies: { refresh_token: "old-refresh" } } as unknown as Request,
      res as unknown as Response,
    );
    expect(authService.refresh).toHaveBeenCalledWith("old-refresh");
    expect(res.cookie).toHaveBeenCalledWith(
      REFRESH_TOKEN_COOKIE_NAME,
      "new-refresh",
      setCookieOptions,
    );
    expect(ok).toEqual({ accessToken: "new-access" });

    authService.refresh.mockRejectedValueOnce(
      new UnauthorizedException({
        code: "REFRESH_TOKEN_INVALID",
        message: "Invalid or expired refresh token",
      }),
    );

    await expect(
      controller.refresh(
        { cookies: { refresh_token: ["invalid"] } } as unknown as Request,
        res as unknown as Response,
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(authService.refresh).toHaveBeenLastCalledWith(undefined);
    expect(res.clearCookie).toHaveBeenCalledWith(
      REFRESH_TOKEN_COOKIE_NAME,
      clearCookieOptions,
    );
  });

  it("logout revokes session scoped to user and clears cookie, failing closed when unauthenticated", async () => {
    await expect(
      controller.logout(
        undefined,
        { cookies: {} } as unknown as Request,
        res as unknown as Response,
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    await controller.logout(
      user,
      { cookies: { refresh_token: "active-rt" } } as unknown as Request,
      res as unknown as Response,
    );
    expect(authService.logout).toHaveBeenCalledWith(user.id, "active-rt");
    expect(res.clearCookie).toHaveBeenCalledWith(
      REFRESH_TOKEN_COOKIE_NAME,
      clearCookieOptions,
    );
  });

  it("me returns authenticated user and fails closed when user is missing", () => {
    expect(() => controller.me(undefined)).toThrow(UnauthorizedException);
    expect(controller.me(user)).toEqual(user);
  });
});
