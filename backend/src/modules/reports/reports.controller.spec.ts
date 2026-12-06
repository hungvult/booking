import { jest } from "@jest/globals";
import { RequestMethod } from "@nestjs/common";
import { METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants";
import { Reflector } from "@nestjs/core";
import {
  IS_PUBLIC_KEY,
  PERMISSIONS_KEY,
} from "../../common/auth/auth.decorators";
import { ReportsController } from "./reports.controller";
import type { ReportsService } from "./reports.service";

describe("ReportsController", () => {
  let reportsService: {
    getBookingsReport: jest.Mock<(...args: unknown[]) => Promise<unknown>>;
  };
  let controller: ReportsController;

  beforeEach(() => {
    reportsService = {
      getBookingsReport: jest.fn(async () => ({})),
    };
    controller = new ReportsController(
      reportsService as unknown as ReportsService,
    );
  });

  it("enforces report:read permission, keeps routes non-public, and exposes route and Swagger metadata", () => {
    const reflector = new Reflector();
    const descriptor = Object.getOwnPropertyDescriptor(
      ReportsController.prototype,
      "getBookingsReport",
    );
    if (!descriptor || typeof descriptor.value !== "function") {
      throw new Error("Missing handler getBookingsReport");
    }
    const handler = descriptor.value as (...args: never[]) => unknown;

    expect(Reflect.getMetadata(PATH_METADATA, ReportsController)).toBe(
      "reports",
    );
    expect(
      reflector.get<boolean>(IS_PUBLIC_KEY, ReportsController),
    ).toBeUndefined();
    expect(reflector.get<string[]>(PERMISSIONS_KEY, ReportsController)).toEqual(
      ["report:read"],
    );

    expect(reflector.get<boolean>(IS_PUBLIC_KEY, handler)).toBeUndefined();
    expect(
      reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
        handler,
        ReportsController,
      ]),
    ).toEqual(["report:read"]);

    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
      RequestMethod.GET,
    );
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe("bookings");

    const apiResponses = Reflect.getMetadata("swagger/apiResponse", handler) as
      Record<string, unknown> | undefined;
    expect(apiResponses).toBeDefined();
    expect(Object.keys(apiResponses ?? {})).toEqual(
      expect.arrayContaining(["200", "400"]),
    );

    const controllerTags = Reflect.getMetadata(
      "swagger/apiUseTags",
      ReportsController,
    ) as string[] | undefined;
    expect(controllerTags).toEqual(["Reports"]);

    const bearerAuth = Reflect.getMetadata(
      "swagger/apiSecurity",
      ReportsController,
    ) as Array<Record<string, unknown>> | undefined;
    expect(bearerAuth).toEqual(expect.arrayContaining([{ bearer: [] }]));
  });

  it("delegates getBookingsReport query to ReportsService", async () => {
    const query = {
      from: "2027-01-01T00:00:00.000Z",
      to: "2027-01-31T23:59:59.999Z",
    };
    const expected = {
      totalBookings: 2,
      grossAmount: 300_000,
      cancellationFees: 0,
      realizedRevenue: 300_000,
      byStatus: [],
      byMonth: [],
    };
    reportsService.getBookingsReport.mockResolvedValueOnce(expected);

    await expect(controller.getBookingsReport(query)).resolves.toEqual(
      expected,
    );
    expect(reportsService.getBookingsReport).toHaveBeenCalledTimes(1);
    expect(reportsService.getBookingsReport).toHaveBeenCalledWith(query);
  });
});
