import { jest } from "@jest/globals";
import { ServiceUnavailableException } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { IS_PUBLIC_KEY } from "../../common/auth/auth.decorators";
import { HealthController } from "./health.controller";
import { HealthCheckResult, HealthService } from "./health.service";

describe("HealthController", () => {
  let moduleRef: TestingModule | undefined;
  let controller: HealthController;
  let check: jest.Mock<() => Promise<HealthCheckResult>>;

  beforeEach(async () => {
    check = jest.fn<() => Promise<HealthCheckResult>>();
    moduleRef = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        {
          provide: HealthService,
          useValue: { check },
        },
      ],
    }).compile();

    controller = moduleRef.get(HealthController);
  });

  afterEach(async () => {
    await moduleRef?.close();
    moduleRef = undefined;
  });

  it("returns HealthService check result", async () => {
    const expected: HealthCheckResult = {
      status: "ok",
      database: "up",
      timestamp: "2026-11-27T00:00:00.000Z",
    };
    check.mockResolvedValue(expected);

    await expect(controller.getHealth()).resolves.toEqual(expected);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("propagates ServiceUnavailableException when DB check fails", async () => {
    check.mockRejectedValue(
      new ServiceUnavailableException({
        code: "DATABASE_UNAVAILABLE",
        message: "Database health check failed",
        details: [],
      }),
    );

    await expect(controller.getHealth()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it("marks HealthController @Public() for global JwtAuthGuard bypass", () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, HealthController)).toBe(true);
  });
});
