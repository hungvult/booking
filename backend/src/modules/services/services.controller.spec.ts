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
    create: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    update: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    updateStatus: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
  let controller: ServicesController;

  beforeEach(() => {
    service = {
      listPublic: jest.fn(async () => ({})),
      listManage: jest.fn(async () => ({})),
      findPublicById: jest.fn(async () => ({})),
      create: jest.fn(async () => ({})),
      update: jest.fn(async () => ({})),
      updateStatus: jest.fn(async () => ({})),
    };
    controller = new ServicesController(service as unknown as ServicesService);
  });

  it("marks listPublic and findPublicById @Public() and guards manage/write routes with service:manage", () => {
    const reflector = new Reflector();
    const getHandler = (name: keyof ServicesController) =>
      Object.getOwnPropertyDescriptor(ServicesController.prototype, name)
        ?.value as (...args: never[]) => unknown;

    expect(
      reflector.get<boolean>(IS_PUBLIC_KEY, getHandler("listPublic")),
    ).toBe(true);
    expect(
      reflector.get<boolean>(IS_PUBLIC_KEY, getHandler("findPublicById")),
    ).toBe(true);

    for (const method of [
      "listManage",
      "create",
      "update",
      "updateStatus",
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

    expect(service.listPublic).toHaveBeenCalledTimes(1);
    expect(service.listManage).toHaveBeenCalledTimes(1);
    expect(service.findPublicById).toHaveBeenCalledTimes(1);
    expect(service.create).toHaveBeenCalledTimes(1);
    expect(service.update).toHaveBeenCalledTimes(1);
    expect(service.updateStatus).toHaveBeenCalledTimes(1);
  });
});
