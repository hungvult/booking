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
import { BookingsController } from "./bookings.controller";
import type { BookingsService } from "./bookings.service";

describe("BookingsController", () => {
  const customerUser: AuthenticatedUser = {
    id: "11111111-1111-4111-8111-111111111111",
    email: "customer@booking.local",
    fullName: "Nguyen Van A",
    role: Role.CUSTOMER,
    permissions: ROLE_PERMISSIONS[Role.CUSTOMER],
  };

  let bookingsService: {
    create: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    listMine: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    findMineById: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    cancelMine: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
  let controller: BookingsController;

  beforeEach(() => {
    bookingsService = {
      create: jest.fn(async () => ({})),
      listMine: jest.fn(async () => ({})),
      findMineById: jest.fn(async () => ({})),
      cancelMine: jest.fn(async () => ({})),
    };
    controller = new BookingsController(
      bookingsService as unknown as BookingsService,
    );
  });

  it("enforces customer booking permissions on each route and keeps IS_PUBLIC_KEY undefined", () => {
    const reflector = new Reflector();
    const getHandler = (
      methodName: keyof BookingsController,
    ): ((...args: never[]) => unknown) => {
      const descriptor = Object.getOwnPropertyDescriptor(
        BookingsController.prototype,
        methodName,
      );
      if (!descriptor || typeof descriptor.value !== "function") {
        throw new Error(`Missing handler ${methodName}`);
      }
      return descriptor.value as (...args: never[]) => unknown;
    };

    expect(
      reflector.get<boolean>(IS_PUBLIC_KEY, BookingsController),
    ).toBeUndefined();
    expect(
      reflector.get<string[]>(PERMISSIONS_KEY, BookingsController),
    ).toBeUndefined();

    const expectedPermissions: Record<
      "create" | "listMine" | "findMineById" | "cancelMine",
      string[]
    > = {
      create: ["booking:create"],
      listMine: ["booking:read_own"],
      findMineById: ["booking:read_own"],
      cancelMine: ["booking:cancel_own"],
    };

    for (const method of [
      "create",
      "listMine",
      "findMineById",
      "cancelMine",
    ] as const) {
      const handler = getHandler(method);
      expect(reflector.get<boolean>(IS_PUBLIC_KEY, handler)).toBeUndefined();
      expect(
        reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
          handler,
          BookingsController,
        ]),
      ).toEqual(expectedPermissions[method]);
    }
  });

  it("throws 401 UNAUTHORIZED when @CurrentUser() is missing across all customer endpoints", () => {
    const scheduleId = "44444444-4444-4444-8444-444444444444";
    const bookingId = "55555555-5555-4555-8555-555555555555";
    const expectUnauthorized = (fn: () => unknown) => {
      let caught: unknown;
      try {
        fn();
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(UnauthorizedException);
      expect((caught as UnauthorizedException).getResponse()).toMatchObject({
        code: "UNAUTHORIZED",
      });
    };

    expectUnauthorized(() =>
      controller.create(undefined, { scheduleId, quantity: 1 }),
    );
    expectUnauthorized(() =>
      controller.listMine(undefined, { page: 1, limit: 10 }),
    );
    expectUnauthorized(() => controller.findMineById(undefined, bookingId));
    expectUnauthorized(() => controller.cancelMine(undefined, bookingId));

    expect(bookingsService.create).not.toHaveBeenCalled();
    expect(bookingsService.listMine).not.toHaveBeenCalled();
    expect(bookingsService.findMineById).not.toHaveBeenCalled();
    expect(bookingsService.cancelMine).not.toHaveBeenCalled();
  });

  it("delegates customer booking endpoints to BookingsService with authenticated customer ID", async () => {
    const createDto = {
      scheduleId: "44444444-4444-4444-8444-444444444444",
      quantity: 2,
      isExclusive: false,
    };
    const createResult = { id: "55555555-5555-4555-8555-555555555555" };
    bookingsService.create.mockResolvedValueOnce(createResult);
    await expect(controller.create(customerUser, createDto)).resolves.toEqual(
      createResult,
    );
    expect(bookingsService.create).toHaveBeenCalledWith(
      customerUser.id,
      createDto,
    );

    const listQuery = { page: 1, limit: 10 };
    const listResult = {
      data: [],
      meta: { total: 0, page: 1, limit: 10, totalPages: 0 },
    };
    bookingsService.listMine.mockResolvedValueOnce(listResult);
    await expect(controller.listMine(customerUser, listQuery)).resolves.toEqual(
      listResult,
    );
    expect(bookingsService.listMine).toHaveBeenCalledWith(
      customerUser.id,
      listQuery,
    );

    const bookingId = "55555555-5555-4555-8555-555555555555";
    bookingsService.findMineById.mockResolvedValueOnce(createResult);
    await expect(
      controller.findMineById(customerUser, bookingId),
    ).resolves.toEqual(createResult);
    expect(bookingsService.findMineById).toHaveBeenCalledWith(
      customerUser.id,
      bookingId,
    );

    bookingsService.cancelMine.mockResolvedValueOnce(createResult);
    await expect(
      controller.cancelMine(customerUser, bookingId),
    ).resolves.toEqual(createResult);
    expect(bookingsService.cancelMine).toHaveBeenCalledWith(
      customerUser.id,
      bookingId,
    );
  });
});
