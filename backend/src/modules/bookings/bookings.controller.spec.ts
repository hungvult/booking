import { jest } from "@jest/globals";
import { RequestMethod, UnauthorizedException } from "@nestjs/common";
import { METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants";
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

  const staffUser: AuthenticatedUser = {
    id: "22222222-2222-4222-8222-222222222222",
    email: "staff@booking.local",
    fullName: "Booking Staff",
    role: Role.STAFF,
    permissions: ROLE_PERMISSIONS[Role.STAFF],
  };

  let bookingsService: {
    create: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    createBatch: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    listMine: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    findMineById: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    cancelMine: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    listManage: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    findManageById: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    confirmByStaff: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    rejectByStaff: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    completeByStaff: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    cancelByStaff: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
  let controller: BookingsController;

  beforeEach(() => {
    bookingsService = {
      create: jest.fn(async () => ({})),
      createBatch: jest.fn(async () => ({})),
      listMine: jest.fn(async () => ({})),
      findMineById: jest.fn(async () => ({})),
      cancelMine: jest.fn(async () => ({})),
      listManage: jest.fn(async () => ({})),
      findManageById: jest.fn(async () => ({})),
      confirmByStaff: jest.fn(async () => ({})),
      rejectByStaff: jest.fn(async () => ({})),
      completeByStaff: jest.fn(async () => ({})),
      cancelByStaff: jest.fn(async () => ({})),
    };
    controller = new BookingsController(
      bookingsService as unknown as BookingsService,
    );
  });

  it("enforces customer and staff booking permissions, route ordering, and Swagger responses", () => {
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
      | "create"
      | "createBatch"
      | "listMine"
      | "findMineById"
      | "cancelMine"
      | "listManage"
      | "findManageById"
      | "confirmByStaff"
      | "rejectByStaff"
      | "completeByStaff"
      | "cancelByStaff",
      string[]
    > = {
      create: ["booking:create"],
      createBatch: ["booking:create"],
      listMine: ["booking:read_own"],
      findMineById: ["booking:read_own"],
      cancelMine: ["booking:cancel_own"],
      listManage: ["booking:read_all"],
      findManageById: ["booking:read_all"],
      confirmByStaff: ["booking:process"],
      rejectByStaff: ["booking:process"],
      completeByStaff: ["booking:process"],
      cancelByStaff: ["booking:process"],
    };

    for (const method of Object.keys(expectedPermissions) as Array<
      keyof typeof expectedPermissions
    >) {
      const handler = getHandler(method);
      expect(reflector.get<boolean>(IS_PUBLIC_KEY, handler)).toBeUndefined();
      expect(
        reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
          handler,
          BookingsController,
        ]),
      ).toEqual(expectedPermissions[method]);
    }

    // Verify route path & HTTP method metadata and static /me before /:id declaration order
    const protoKeys = Object.getOwnPropertyNames(BookingsController.prototype);
    expect(protoKeys.indexOf("listMine")).toBeLessThan(
      protoKeys.indexOf("findManageById"),
    );
    expect(protoKeys.indexOf("findMineById")).toBeLessThan(
      protoKeys.indexOf("findManageById"),
    );

    const routeExpectations: Array<
      [keyof BookingsController, RequestMethod, string]
    > = [
      ["create", RequestMethod.POST, "/"],
      ["createBatch", RequestMethod.POST, "batch"],
      ["listManage", RequestMethod.GET, "/"],
      ["listMine", RequestMethod.GET, "me"],
      ["findMineById", RequestMethod.GET, "me/:id"],
      ["findManageById", RequestMethod.GET, ":id"],
      ["confirmByStaff", RequestMethod.PATCH, ":id/confirm"],
      ["rejectByStaff", RequestMethod.PATCH, ":id/reject"],
      ["completeByStaff", RequestMethod.PATCH, ":id/complete"],
      ["cancelByStaff", RequestMethod.PATCH, ":id/cancel"],
    ];

    for (const [method, httpMethod, path] of routeExpectations) {
      const handler = getHandler(method);
      expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(httpMethod);
      expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(path);
    }

    const batchApiResponses = Reflect.getMetadata(
      "swagger/apiResponse",
      getHandler("createBatch"),
    ) as Record<string, unknown> | undefined;
    expect(batchApiResponses).toBeDefined();
    expect(Object.keys(batchApiResponses ?? {})).toEqual(
      expect.arrayContaining(["201", "400", "403", "404", "409"]),
    );

    for (const method of [
      "confirmByStaff",
      "rejectByStaff",
      "completeByStaff",
      "cancelByStaff",
    ] as const) {
      const apiResponses = Reflect.getMetadata(
        "swagger/apiResponse",
        getHandler(method),
      ) as Record<string, unknown> | undefined;
      expect(apiResponses).toBeDefined();
      expect(Object.keys(apiResponses ?? {})).toEqual(
        expect.arrayContaining(["200", "400", "403", "404", "409"]),
      );
    }
  });

  it("throws 401 UNAUTHORIZED when @CurrentUser() is missing across user-scoped and staff transition endpoints", () => {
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
      controller.createBatch(undefined, {
        items: [{ scheduleId, quantity: 1 }],
      }),
    );
    expectUnauthorized(() =>
      controller.listMine(undefined, { page: 1, limit: 10 }),
    );
    expectUnauthorized(() => controller.findMineById(undefined, bookingId));
    expectUnauthorized(() => controller.cancelMine(undefined, bookingId));
    expectUnauthorized(() => controller.confirmByStaff(undefined, bookingId));
    expectUnauthorized(() => controller.rejectByStaff(undefined, bookingId));
    expectUnauthorized(() => controller.completeByStaff(undefined, bookingId));
    expectUnauthorized(() => controller.cancelByStaff(undefined, bookingId));

    expect(bookingsService.create).not.toHaveBeenCalled();
    expect(bookingsService.createBatch).not.toHaveBeenCalled();
    expect(bookingsService.listMine).not.toHaveBeenCalled();
    expect(bookingsService.findMineById).not.toHaveBeenCalled();
    expect(bookingsService.cancelMine).not.toHaveBeenCalled();
    expect(bookingsService.confirmByStaff).not.toHaveBeenCalled();
    expect(bookingsService.rejectByStaff).not.toHaveBeenCalled();
    expect(bookingsService.completeByStaff).not.toHaveBeenCalled();
    expect(bookingsService.cancelByStaff).not.toHaveBeenCalled();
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

    const batchDto = {
      items: [createDto],
    };
    const batchResult = { bookings: [createResult], totalAmount: 300_000 };
    bookingsService.createBatch.mockResolvedValueOnce(batchResult);
    await expect(
      controller.createBatch(customerUser, batchDto),
    ).resolves.toEqual(batchResult);
    expect(bookingsService.createBatch).toHaveBeenCalledWith(
      customerUser.id,
      batchDto,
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

  it("delegates staff queue and transition endpoints to BookingsService with staff actor ID", async () => {
    const bookingId = "55555555-5555-4555-8555-555555555555";
    const summaryResult = { id: bookingId };
    const listQuery = {
      page: 1,
      limit: 10,
      customerId: customerUser.id,
    };
    const listResult = {
      data: [],
      meta: { total: 0, page: 1, limit: 10, totalPages: 0 },
    };

    bookingsService.listManage.mockResolvedValueOnce(listResult);
    await expect(controller.listManage(listQuery)).resolves.toEqual(listResult);
    expect(bookingsService.listManage).toHaveBeenCalledWith(listQuery);

    bookingsService.findManageById.mockResolvedValueOnce(summaryResult);
    await expect(controller.findManageById(bookingId)).resolves.toEqual(
      summaryResult,
    );
    expect(bookingsService.findManageById).toHaveBeenCalledWith(bookingId);

    bookingsService.confirmByStaff.mockResolvedValueOnce(summaryResult);
    await expect(
      controller.confirmByStaff(staffUser, bookingId),
    ).resolves.toEqual(summaryResult);
    expect(bookingsService.confirmByStaff).toHaveBeenCalledWith(
      bookingId,
      staffUser.id,
    );

    bookingsService.rejectByStaff.mockResolvedValueOnce(summaryResult);
    await expect(
      controller.rejectByStaff(staffUser, bookingId),
    ).resolves.toEqual(summaryResult);
    expect(bookingsService.rejectByStaff).toHaveBeenCalledWith(
      bookingId,
      staffUser.id,
    );

    bookingsService.completeByStaff.mockResolvedValueOnce(summaryResult);
    await expect(
      controller.completeByStaff(staffUser, bookingId),
    ).resolves.toEqual(summaryResult);
    expect(bookingsService.completeByStaff).toHaveBeenCalledWith(
      bookingId,
      staffUser.id,
    );

    bookingsService.cancelByStaff.mockResolvedValueOnce(summaryResult);
    await expect(
      controller.cancelByStaff(staffUser, bookingId),
    ).resolves.toEqual(summaryResult);
    expect(bookingsService.cancelByStaff).toHaveBeenCalledWith(
      bookingId,
      staffUser.id,
    );
  });
});
