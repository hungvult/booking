import { jest } from "@jest/globals";
import { Logger, ServiceUnavailableException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma/prisma.service";
import {
  DATABASE_UNAVAILABLE_CODE,
  DATABASE_UNAVAILABLE_MESSAGE,
  HEALTH_DB_TIMEOUT_MS,
  HealthService,
} from "./health.service";

describe("HealthService", () => {
  const isoUtcRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
  let checkConnection: jest.Mock<() => Promise<void>>;
  let service: HealthService;
  let loggerErrorSpy: jest.SpiedFunction<typeof Logger.prototype.error>;

  beforeEach(() => {
    checkConnection = jest.fn<() => Promise<void>>();
    loggerErrorSpy = jest
      .spyOn(Logger.prototype, "error")
      .mockImplementation(() => undefined);
    service = new HealthService({
      checkConnection,
    } as unknown as PrismaService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it("returns ok and up status with UTC timestamp when DB is reachable", async () => {
    checkConnection.mockResolvedValue(undefined);

    const result = await service.check();

    expect(checkConnection).toHaveBeenCalledTimes(1);
    expect(result.status).toBe("ok");
    expect(result.database).toBe("up");
    expect(result.timestamp).toMatch(isoUtcRegex);
    expect(loggerErrorSpy).not.toHaveBeenCalled();
  });

  it("logs redacted error, preserves cause, and throws 503 standard error payload on DB failure", async () => {
    const dbError = new Error(
      "ECONNREFUSED postgresql://secret:pass@host:5432/db",
    );
    checkConnection.mockRejectedValue(dbError);

    let caught: unknown;
    try {
      await service.check();
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ServiceUnavailableException);
    const exception = caught as ServiceUnavailableException;
    expect(exception.cause).toBe(dbError);
    expect(exception.getResponse()).toEqual({
      code: DATABASE_UNAVAILABLE_CODE,
      message: DATABASE_UNAVAILABLE_MESSAGE,
      details: [],
    });

    const serialized = JSON.stringify(exception.getResponse());
    expect(serialized).not.toContain("secret");
    expect(serialized).not.toContain("ECONNREFUSED");

    expect(loggerErrorSpy).toHaveBeenCalledTimes(1);
    const logged = String(loggerErrorSpy.mock.calls[0]?.[0] ?? "");
    expect(logged).toContain("postgresql://***@host:5432/db");
    expect(logged).not.toContain("secret:pass");
  });

  it("logs non-Error thrown values cleanly", async () => {
    checkConnection.mockRejectedValue("socket closed");

    await expect(service.check()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(loggerErrorSpy).toHaveBeenCalledWith(
      "Database health check failed: socket closed",
    );
  });

  it("times out hung DB probes with 503 and leaves no active timers", async () => {
    jest.useFakeTimers();
    checkConnection.mockReturnValue(new Promise<void>(() => undefined));

    const resultPromise = service.check();
    const assertion = expect(resultPromise).rejects.toMatchObject({
      response: {
        code: DATABASE_UNAVAILABLE_CODE,
        message: DATABASE_UNAVAILABLE_MESSAGE,
        details: [],
      },
    });

    await jest.advanceTimersByTimeAsync(HEALTH_DB_TIMEOUT_MS);
    await assertion;

    expect(jest.getTimerCount()).toBe(0);
    expect(loggerErrorSpy).toHaveBeenCalledWith(
      "Database health check failed: Database health check timed out",
    );
  });

  it("deduplicates concurrent calls into a single DB probe", async () => {
    let resolveProbe: (() => void) | undefined;
    checkConnection.mockReturnValue(
      new Promise<void>((resolve) => {
        resolveProbe = resolve;
      }),
    );

    const first = service.check();
    const second = service.check();
    expect(checkConnection).toHaveBeenCalledTimes(1);

    resolveProbe?.();
    const [r1, r2] = await Promise.all([first, second]);
    expect(r1.status).toBe("ok");
    expect(r2.status).toBe("ok");
  });

  it("fails fast on subsequent checks while a timed-out probe is still pending and recovers after it settles", async () => {
    jest.useFakeTimers();
    let rejectHungProbe: ((reason?: unknown) => void) | undefined;
    checkConnection
      .mockReturnValueOnce(
        new Promise<void>((_, reject) => {
          rejectHungProbe = reject;
        }),
      )
      .mockResolvedValueOnce(undefined);

    const firstAttempt = expect(service.check()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    await jest.advanceTimersByTimeAsync(HEALTH_DB_TIMEOUT_MS);
    await firstAttempt;

    await expect(service.check()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(checkConnection).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);

    rejectHungProbe?.(new Error("late socket timeout"));
    await Promise.resolve();
    await Promise.resolve();

    const recovered = await service.check();
    expect(recovered.status).toBe("ok");
    expect(checkConnection).toHaveBeenCalledTimes(2);
  });
});
