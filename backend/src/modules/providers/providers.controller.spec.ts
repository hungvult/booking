import { jest } from "@jest/globals";
import { Reflector } from "@nestjs/core";
import {
  IS_PUBLIC_KEY,
  PERMISSIONS_KEY,
} from "../../common/auth/auth.decorators";
import { ProvidersController } from "./providers.controller";
import type { ProvidersService } from "./providers.service";

describe("ProvidersController", () => {
  let service: {
    listPublic: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    listManage: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    findPublicById: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    create: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    update: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    updateStatus: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
  let controller: ProvidersController;

  beforeEach(() => {
    service = {
      listPublic: jest.fn(async () => ({})),
      listManage: jest.fn(async () => ({})),
      findPublicById: jest.fn(async () => ({})),
      create: jest.fn(async () => ({})),
      update: jest.fn(async () => ({})),
      updateStatus: jest.fn(async () => ({})),
    };
    controller = new ProvidersController(
      service as unknown as ProvidersService,
    );
  });

  it("marks public read routes @Public() and guards manage/write routes with provider:manage", () => {
    const reflector = new Reflector();
    const getHandler = (name: keyof ProvidersController) =>
      Object.getOwnPropertyDescriptor(ProvidersController.prototype, name)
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
      ).toEqual(["provider:manage"]);
    }
  });

  it("delegates controller calls to ProvidersService", async () => {
    await controller.listPublic({ page: 1, limit: 10 });
    await controller.listManage({ page: 1, limit: 10, isActive: false });
    await controller.findPublicById("22222222-2222-4222-8222-222222222222");
    await controller.create({ name: "Spa Hub" });
    await controller.update("22222222-2222-4222-8222-222222222222", {
      name: "Spa Hub Updated",
    });
    await controller.updateStatus("22222222-2222-4222-8222-222222222222", {
      isActive: true,
    });

    expect(service.listPublic).toHaveBeenCalledTimes(1);
    expect(service.listManage).toHaveBeenCalledTimes(1);
    expect(service.findPublicById).toHaveBeenCalledTimes(1);
    expect(service.create).toHaveBeenCalledTimes(1);
    expect(service.update).toHaveBeenCalledTimes(1);
    expect(service.updateStatus).toHaveBeenCalledTimes(1);
  });
});
