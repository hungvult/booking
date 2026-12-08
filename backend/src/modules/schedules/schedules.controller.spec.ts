import { jest } from "@jest/globals";
import { Reflector } from "@nestjs/core";
import {
  IS_PUBLIC_KEY,
  PERMISSIONS_KEY,
} from "../../common/auth/auth.decorators";
import { SchedulesController } from "./schedules.controller";
import type { SchedulesService } from "./schedules.service";

describe("SchedulesController", () => {
  let service: {
    listPublic: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    listManage: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    findPublicById: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    create: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    update: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    updateStatus: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
  let controller: SchedulesController;

  beforeEach(() => {
    service = {
      listPublic: jest.fn(async () => ({})),
      listManage: jest.fn(async () => ({})),
      findPublicById: jest.fn(async () => ({})),
      create: jest.fn(async () => ({})),
      update: jest.fn(async () => ({})),
      updateStatus: jest.fn(async () => ({})),
    };
    controller = new SchedulesController(
      service as unknown as SchedulesService,
    );
  });

  it("marks public read routes @Public() and guards manage/write routes with schedule:manage", () => {
    const reflector = new Reflector();
    const getHandler = (name: keyof SchedulesController) =>
      Object.getOwnPropertyDescriptor(SchedulesController.prototype, name)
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
      ).toEqual(["schedule:manage"]);
    }

    const updateResponses = Reflect.getMetadata(
      "swagger/apiResponse",
      getHandler("update"),
    ) as Record<string, unknown> | undefined;
    expect(Object.keys(updateResponses ?? {})).toEqual(
      expect.arrayContaining(["200", "400", "401", "403", "404", "409"]),
    );
  });

  it("delegates controller calls to SchedulesService", async () => {
    await controller.listPublic({ page: 1, limit: 10 });
    await controller.listManage({ page: 1, limit: 10, isActive: true });
    await controller.findPublicById("44444444-4444-4444-8444-444444444444");
    await controller.create({
      serviceUnitId: "55555555-5555-4555-8555-555555555555",
      startTime: "2027-01-10T09:00:00.000Z",
    });
    await controller.update("44444444-4444-4444-8444-444444444444", {
      capacity: 8,
    });
    await controller.updateStatus("44444444-4444-4444-8444-444444444444", {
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
