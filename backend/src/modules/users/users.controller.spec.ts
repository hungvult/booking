import { jest } from "@jest/globals";
import { UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Role } from "@prisma/client";
import {
  IS_PUBLIC_KEY,
  PERMISSIONS_KEY,
} from "../../common/auth/auth.decorators";
import type { AuthenticatedUser } from "../../common/auth/auth.types";
import { ROLE_PERMISSIONS } from "../../common/auth/rbac.constants";
import { UsersController } from "./users.controller";
import type { UsersService } from "./users.service";

describe("UsersController", () => {
  const actor: AuthenticatedUser = {
    id: "11111111-1111-4111-8111-111111111111",
    email: "admin@booking.local",
    fullName: "System Admin",
    role: Role.ADMIN,
    permissions: ROLE_PERMISSIONS[Role.ADMIN],
  };

  let usersService: {
    listUsers: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    updateUserRole: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    updateUserStatus: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
  let controller: UsersController;

  beforeEach(() => {
    usersService = {
      listUsers: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
      updateUserRole: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
      updateUserStatus: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
    };
    controller = new UsersController(usersService as unknown as UsersService);
  });

  it("guards all endpoints with user:manage permission and keeps all routes non-public", () => {
    const reflector = new Reflector();
    const getHandler = (
      methodName: keyof UsersController,
    ): ((...args: never[]) => unknown) => {
      const descriptor = Object.getOwnPropertyDescriptor(
        UsersController.prototype,
        methodName,
      );
      if (!descriptor || typeof descriptor.value !== "function") {
        throw new Error(`Missing handler ${methodName}`);
      }
      return descriptor.value as (...args: never[]) => unknown;
    };

    expect(reflector.get<string[]>(PERMISSIONS_KEY, UsersController)).toEqual([
      "user:manage",
    ]);
    expect(
      reflector.get<boolean>(IS_PUBLIC_KEY, UsersController),
    ).toBeUndefined();

    for (const method of ["listUsers", "updateRole", "updateStatus"] as const) {
      const handler = getHandler(method);
      expect(reflector.get<boolean>(IS_PUBLIC_KEY, handler)).toBeUndefined();
      expect(
        reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
          handler,
          UsersController,
        ]),
      ).toEqual(["user:manage"]);
    }
  });

  it("delegates listUsers and updateRole to UsersService", async () => {
    const query = { role: Role.STAFF, isActive: true, page: 2, limit: 5 };
    const listResult = {
      data: [],
      meta: { total: 0, page: 2, limit: 5, totalPages: 0 },
    };
    usersService.listUsers.mockResolvedValueOnce(listResult);

    await expect(controller.listUsers(query)).resolves.toEqual(listResult);
    expect(usersService.listUsers).toHaveBeenCalledWith(query);

    const targetId = "22222222-2222-4222-8222-222222222222";
    const roleResult = {
      id: targetId,
      email: "staff@booking.local",
      fullName: "Booking Staff",
      role: Role.ADMIN,
      isActive: true,
    };
    usersService.updateUserRole.mockResolvedValueOnce(roleResult);

    await expect(
      controller.updateRole(targetId, { role: Role.ADMIN }),
    ).resolves.toEqual(roleResult);
    expect(usersService.updateUserRole).toHaveBeenCalledWith(targetId, {
      role: Role.ADMIN,
    });
  });

  it("delegates updateStatus with authenticated actor ID and fails closed when @CurrentUser() is missing", async () => {
    const targetId = "22222222-2222-4222-8222-222222222222";

    expect(() =>
      controller.updateStatus(targetId, { isActive: false }, undefined),
    ).toThrow(UnauthorizedException);
    expect(usersService.updateUserStatus).not.toHaveBeenCalled();

    const statusResult = {
      id: targetId,
      email: "staff@booking.local",
      fullName: "Booking Staff",
      role: Role.STAFF,
      isActive: false,
    };
    usersService.updateUserStatus.mockResolvedValueOnce(statusResult);

    await expect(
      controller.updateStatus(targetId, { isActive: false }, actor),
    ).resolves.toEqual(statusResult);
    expect(usersService.updateUserStatus).toHaveBeenCalledWith(
      targetId,
      { isActive: false },
      actor.id,
    );
  });
});
