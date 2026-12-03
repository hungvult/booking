import { jest } from "@jest/globals";
import {
  ArgumentsHost,
  BadRequestException,
  HttpException,
  HttpStatus,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { AllExceptionsFilter } from "./all-exceptions.filter";

function createHttpHost(
  request: { originalUrl?: string; url?: string },
  headersSent = false,
) {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const response = { headersSent, status };

  const host = {
    getType: () => "http",
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;

  return { host, status, json };
}

describe("AllExceptionsFilter", () => {
  const isoUtcRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
  let filter: AllExceptionsFilter;
  let loggerErrorSpy: jest.SpiedFunction<typeof Logger.prototype.error>;
  let loggerWarnSpy: jest.SpiedFunction<typeof Logger.prototype.warn>;

  beforeEach(() => {
    filter = new AllExceptionsFilter();
    loggerErrorSpy = jest
      .spyOn(Logger.prototype, "error")
      .mockImplementation(() => undefined);
    loggerWarnSpy = jest
      .spyOn(Logger.prototype, "warn")
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("formats structured HttpException into Spec 4.4 error envelope and strips query string", () => {
    const { host, status, json } = createHttpHost({
      originalUrl: "/api/v1/health?probe=1",
    });

    filter.catch(
      new ServiceUnavailableException({
        code: "DATABASE_UNAVAILABLE",
        message: "Database health check failed",
        details: [],
      }),
      host,
    );

    expect(status).toHaveBeenCalledWith(503);
    expect(json).toHaveBeenCalledWith({
      statusCode: 503,
      error: "Service Unavailable",
      code: "DATABASE_UNAVAILABLE",
      message: "Database health check failed",
      details: [],
      timestamp: expect.stringMatching(isoUtcRegex),
      path: "/api/v1/health",
    });
    expect(loggerErrorSpy).not.toHaveBeenCalled();
  });

  it("maps array validation messages to details with Validation failed summary", () => {
    const { host, status, json } = createHttpHost({
      url: "/api/v1/auth/register",
    });

    filter.catch(
      new BadRequestException(["email must be an email", "password too short"]),
      host,
    );

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      statusCode: 400,
      error: "Bad Request",
      code: "BAD_REQUEST",
      message: "Validation failed",
      details: ["email must be an email", "password too short"],
      timestamp: expect.stringMatching(isoUtcRegex),
      path: "/api/v1/auth/register",
    });
  });

  it("handles string and non-object HttpException payloads and falls back safely", () => {
    const { host: h1, status: s1, json: j1 } = createHttpHost({ url: "" });
    filter.catch(new HttpException("Denied", HttpStatus.FORBIDDEN), h1);

    expect(s1).toHaveBeenCalledWith(403);
    expect(j1).toHaveBeenCalledWith({
      statusCode: 403,
      error: "Forbidden",
      code: "FORBIDDEN",
      message: "Denied",
      details: [],
      timestamp: expect.stringMatching(isoUtcRegex),
      path: "/",
    });

    const {
      host: h2,
      status: s2,
      json: j2,
    } = createHttpHost({
      url: "?foo=bar",
    });
    filter.catch(new HttpException(["unexpected"], 499), h2);

    expect(s2).toHaveBeenCalledWith(499);
    expect(j2).toHaveBeenCalledWith({
      statusCode: 499,
      error: "Error",
      code: "ERROR",
      message: "Error",
      details: [],
      timestamp: expect.stringMatching(isoUtcRegex),
      path: "/",
    });
  });

  it("preserves explicit details alongside array messages and ignores blank payload strings", () => {
    const { host, status, json } = createHttpHost({
      originalUrl: "/api/v1/users",
    });

    filter.catch(
      new BadRequestException({
        error: "   ",
        code: "   ",
        message: ["ignored summary array"],
        details: [{ field: "role", message: "invalid" }],
      }),
      host,
    );

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      statusCode: 400,
      error: "Bad Request",
      code: "BAD_REQUEST",
      message: "Validation failed",
      details: [{ field: "role", message: "invalid" }],
      timestamp: expect.stringMatching(isoUtcRegex),
      path: "/api/v1/users",
    });
  });

  it("converts unexpected errors to redacted 500 Internal Server Error", () => {
    const { host, status, json } = createHttpHost({ url: "/api/v1/boom" });

    filter.catch(new Error("crash postgresql://user:secret@db:5432/app"), host);

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({
      statusCode: 500,
      error: "Internal Server Error",
      code: "INTERNAL_SERVER_ERROR",
      message: "Internal server error",
      details: [],
      timestamp: expect.stringMatching(isoUtcRegex),
      path: "/api/v1/boom",
    });
    expect(loggerErrorSpy).toHaveBeenCalledTimes(1);
    const logged = String(loggerErrorSpy.mock.calls[0]?.[0] ?? "");
    expect(logged).toContain("postgresql://***@db:5432/app");
    expect(logged).not.toContain("user:secret");
  });

  it("masks uncontracted 5xx HttpException strings, arrays, leaked error fields, and blank-code objects while logging sanitized error and cause", () => {
    const {
      host: h1,
      status: s1,
      json: j1,
    } = createHttpHost({ url: "/api/v1/internal-error" });
    filter.catch(
      new InternalServerErrorException(
        "db down postgresql://u:p@db:5432/app?password=topsecret",
      ),
      h1,
    );

    expect(s1).toHaveBeenCalledWith(500);
    expect(j1).toHaveBeenCalledWith({
      statusCode: 500,
      error: "Internal Server Error",
      code: "INTERNAL_SERVER_ERROR",
      message: "Internal server error",
      details: [],
      timestamp: expect.stringMatching(isoUtcRegex),
      path: "/api/v1/internal-error",
    });
    expect(loggerErrorSpy).toHaveBeenCalledTimes(1);
    const firstLog = String(loggerErrorSpy.mock.calls[0]?.[0] ?? "");
    expect(firstLog).toContain("postgresql://***@db:5432/app?password=***");
    expect(firstLog).not.toContain("topsecret");

    const {
      host: h2,
      status: s2,
      json: j2,
    } = createHttpHost({ url: "/api/v1/upstream" });
    filter.catch(
      new HttpException(
        {
          error: "secret db detail",
          code: "   ",
          message: "raw sql error",
          details: ["SELECT * FROM users"],
        },
        502,
      ),
      h2,
    );

    expect(s2).toHaveBeenCalledWith(502);
    expect(j2).toHaveBeenCalledWith({
      statusCode: 502,
      error: "Bad Gateway",
      code: "BAD_GATEWAY",
      message: "Internal server error",
      details: [],
      timestamp: expect.stringMatching(isoUtcRegex),
      path: "/api/v1/upstream",
    });
    expect(loggerErrorSpy).toHaveBeenCalledTimes(2);

    const {
      host: h3,
      status: s3,
      json: j3,
    } = createHttpHost({ url: "/api/v1/wrapped" });
    filter.catch(
      new HttpException(["internal array"], 500, {
        cause: new Error("root postgresql://u:p@h/db?pwd=secret"),
      }),
      h3,
    );

    expect(s3).toHaveBeenCalledWith(500);
    expect(j3).toHaveBeenCalledWith({
      statusCode: 500,
      error: "Internal Server Error",
      code: "INTERNAL_SERVER_ERROR",
      message: "Internal server error",
      details: [],
      timestamp: expect.stringMatching(isoUtcRegex),
      path: "/api/v1/wrapped",
    });
    expect(loggerErrorSpy).toHaveBeenCalledTimes(3);
    const thirdLog = String(loggerErrorSpy.mock.calls[2]?.[0] ?? "");
    expect(thirdLog).toContain("postgresql://***@h/db?pwd=***");
    expect(thirdLog).not.toContain("pwd=secret");
  });

  it("skips non-http contexts and already-sent responses", () => {
    const nonHttpHost = {
      getType: () => "rpc",
    } as unknown as ArgumentsHost;
    expect(() => filter.catch(new Error("rpc"), nonHttpHost)).not.toThrow();

    const { host, status } = createHttpHost({ url: "/api/v1/health" }, true);
    filter.catch(new Error("late"), host);
    expect(status).not.toHaveBeenCalled();
    expect(loggerWarnSpy).toHaveBeenCalledTimes(1);
  });
});
