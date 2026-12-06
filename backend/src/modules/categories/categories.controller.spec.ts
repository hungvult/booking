import { jest } from "@jest/globals";
import { Reflector } from "@nestjs/core";
import {
  IS_PUBLIC_KEY,
  PERMISSIONS_KEY,
} from "../../common/auth/auth.decorators";
import { CategoriesController } from "./categories.controller";
import type { CategoriesService } from "./categories.service";

describe("CategoriesController", () => {
  let service: {
    listPublic: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    listManage: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    findPublicById: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    create: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    update: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
    updateStatus: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
  let controller: CategoriesController;

  beforeEach(() => {
    service = {
      listPublic: jest.fn(async () => ({})),
      listManage: jest.fn(async () => ({})),
      findPublicById: jest.fn(async () => ({})),
      create: jest.fn(async () => ({})),
      update: jest.fn(async () => ({})),
      updateStatus: jest.fn(async () => ({})),
    };
    controller = new CategoriesController(
      service as unknown as CategoriesService,
    );
  });

  it("marks listPublic and findPublicById @Public() and requires service:manage on write/manage routes", () => {
    const reflector = new Reflector();
    const getHandler = (name: keyof CategoriesController) =>
      Object.getOwnPropertyDescriptor(CategoriesController.prototype, name)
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

  it("delegates controller calls to CategoriesService", async () => {
    await controller.listPublic({ page: 1, limit: 10 });
    await controller.listManage({ page: 1, limit: 10, isActive: true });
    await controller.findPublicById("11111111-1111-4111-8111-111111111111");
    await controller.create({ name: "Spa" });
    await controller.update("11111111-1111-4111-8111-111111111111", {
      name: "Wellness",
    });
    await controller.updateStatus("11111111-1111-4111-8111-111111111111", {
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
