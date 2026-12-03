import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Role } from "@prisma/client";
import { Public, RequirePermissions } from "./auth.decorators";
import type { AuthenticatedRequest, AuthenticatedUser } from "./auth.types";
import { PermissionsGuard } from "./permissions.guard";
import { ROLE_PERMISSIONS } from "./rbac.constants";

class GuardTestController {
  @Public()
  publicOnly(this: void): void {}

  @Public()
  @RequirePermissions("user:manage")
  publicWithPermissions(this: void): void {}

  authenticatedNoPerms(this: void): void {}

  @RequirePermissions("user:manage")
  manageUsers(this: void): void {}

  @RequirePermissions("service:read", "booking:create")
  createBooking(this: void): void {}
}

function createContext(
  user: AuthenticatedUser | undefined,
  handler: (this: void, ...args: never[]) => void,
  controllerClass: new (...args: never[]) => unknown = GuardTestController,
): ExecutionContext {
  const request = { user } as unknown as AuthenticatedRequest;
  return {
    getHandler: () => handler,
    getClass: () => controllerClass,
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

describe("PermissionsGuard", () => {
  const guard = new PermissionsGuard(new Reflector());

  const makeUser = (role: Role): AuthenticatedUser => ({
    id: "11111111-1111-4111-8111-111111111111",
    email: `${role.toLowerCase()}@booking.local`,
    fullName: `${role} User`,
    role,
    permissions: ROLE_PERMISSIONS[role],
  });

  it("allows @Public() routes only when no @RequirePermissions() is set", () => {
    const ctx = createContext(
      undefined,
      GuardTestController.prototype.publicOnly,
    );
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it("fails closed with 401 UNAUTHORIZED when @Public() co-exists with @RequirePermissions() and user is missing", () => {
    const ctx = createContext(
      undefined,
      GuardTestController.prototype.publicWithPermissions,
    );
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
    try {
      guard.canActivate(ctx);
    } catch (err) {
      expect((err as UnauthorizedException).getResponse()).toEqual({
        code: "UNAUTHORIZED",
        message: "Authentication required",
      });
    }
  });

  it("rejects non-@Public() route when request.user is absent", () => {
    const ctx = createContext(
      undefined,
      GuardTestController.prototype.authenticatedNoPerms,
    );
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });

  it("allows authenticated user when no @RequirePermissions() metadata is set", () => {
    const ctx = createContext(
      makeUser(Role.CUSTOMER),
      GuardTestController.prototype.authenticatedNoPerms,
    );
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it("allows user possessing all required permissions", () => {
    expect(
      guard.canActivate(
        createContext(
          makeUser(Role.ADMIN),
          GuardTestController.prototype.manageUsers,
        ),
      ),
    ).toBe(true);

    expect(
      guard.canActivate(
        createContext(
          makeUser(Role.CUSTOMER),
          GuardTestController.prototype.createBooking,
        ),
      ),
    ).toBe(true);
  });

  it("rejects user missing required permission with 403 FORBIDDEN", () => {
    for (const role of [Role.CUSTOMER, Role.STAFF]) {
      const ctx = createContext(
        makeUser(role),
        GuardTestController.prototype.manageUsers,
      );
      expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
      try {
        guard.canActivate(ctx);
      } catch (err) {
        expect((err as ForbiddenException).getResponse()).toEqual({
          code: "FORBIDDEN",
          message: "Insufficient permissions",
        });
      }
    }
  });
});
