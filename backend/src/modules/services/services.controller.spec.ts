import { jest } from "@jest/globals";
import { Reflector } from "@nestjs/core";
import { BookingMode } from "@prisma/client";
import {
  IS_PUBLIC_KEY,
  PERMISSIONS_KEY,
} from "../../common/auth/auth.decorators";
import { ServicesController } from "./services.controller";
import type { ServicesService } from "./services.service";

describe("ServicesController", () => {
  let service: {
    listPublic: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    listManage: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    findPublicById: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    getPublicAvailability: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    create: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    update: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    updateStatus: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    createUnit: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    updateUnit: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    updateUnitStatus: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
  let controller: ServicesController;

  beforeEach(() => {
    service = {
      listPublic: jest.fn(async () => ({})),
      listManage: jest.fn(async () => ({})),
      findPublicById: jest.fn(async () => ({})),
      getPublicAvailability: jest.fn(async () => ({})),
      create: jest.fn(async () => ({})),
      update: jest.fn(async () => ({})),
      updateStatus: jest.fn(async () => ({})),
      createUnit: jest.fn(async () => ({})),
      updateUnit: jest.fn(async () => ({})),
      updateUnitStatus: jest.fn(async () => ({})),
    };
    controller = new ServicesController(service as unknown as ServicesService);
  });

  it("marks public routes @Public() and guards manage/write routes with service:manage", () => {
    const reflector = new Reflector();
    const getHandler = (name: keyof ServicesController) =>
      Object.getOwnPropertyDescriptor(ServicesController.prototype, name)
        ?.value as (...args: never[]) => unknown;

    for (const publicMethod of [
      "listPublic",
      "findPublicById",
      "getPublicAvailability",
    ] as const) {
      expect(
        reflector.get<boolean>(IS_PUBLIC_KEY, getHandler(publicMethod)),
      ).toBe(true);
    }

    for (const method of [
      "listManage",
      "create",
      "update",
      "updateStatus",
      "createUnit",
      "updateUnit",
      "updateUnitStatus",
    ] as const) {
      expect(
        reflector.get<boolean>(IS_PUBLIC_KEY, getHandler(method)),
      ).toBeUndefined();
      expect(
        reflector.get<string[]>(PERMISSIONS_KEY, getHandler(method)),
      ).toEqual(["service:manage"]);
    }
  });

  it("delegates controller methods to ServicesService", async () => {
    await controller.listPublic({ page: 1, limit: 10 });
    await controller.listManage({ page: 1, limit: 10, isActive: true });
    await controller.findPublicById("33333333-3333-4333-8333-333333333333");
    await controller.getPublicAvailability(
      "33333333-3333-4333-8333-333333333333",
      {
        from: "2027-01-10T00:00:00.000Z",
        to: "2027-01-17T00:00:00.000Z",
      },
    );
    await controller.create({
      providerId: "11111111-1111-4111-8111-111111111111",
      categoryId: "22222222-2222-4222-8222-222222222222",
      name: "Class",
      durationMinutes: 60,
      price: 100000,
      capacity: 10,
      bookingMode: BookingMode.SHARED_ONLY,
    });
    await controller.update("33333333-3333-4333-8333-333333333333", {
      price: 120000,
    });
    await controller.updateStatus("33333333-3333-4333-8333-333333333333", {
      isActive: false,
    });
    await controller.createUnit("33333333-3333-4333-8333-333333333333", {
      name: "Court 1",
    });
    await controller.updateUnit(
      "33333333-3333-4333-8333-333333333333",
      "55555555-5555-4555-8555-555555555555",
      { name: "Court A" },
    );
    await controller.updateUnitStatus(
      "33333333-3333-4333-8333-333333333333",
      "55555555-5555-4555-8555-555555555555",
      { isActive: false },
    );

    expect(service.listPublic).toHaveBeenCalledTimes(1);
    expect(service.listManage).toHaveBeenCalledTimes(1);
    expect(service.findPublicById).toHaveBeenCalledTimes(1);
    expect(service.getPublicAvailability).toHaveBeenCalledTimes(1);
    expect(service.create).toHaveBeenCalledTimes(1);
    expect(service.update).toHaveBeenCalledTimes(1);
    expect(service.updateStatus).toHaveBeenCalledTimes(1);
    expect(service.createUnit).toHaveBeenCalledTimes(1);
    expect(service.updateUnit).toHaveBeenCalledTimes(1);
    expect(service.updateUnitStatus).toHaveBeenCalledTimes(1);
  });
});
