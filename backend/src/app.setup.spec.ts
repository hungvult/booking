import { jest } from "@jest/globals";
import {
  Body,
  Controller,
  Get,
  INestApplication,
  Post,
  Req,
  ValidationPipe,
} from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { IsEmail, IsInt, Min } from "class-validator";
import type { Request } from "express";
import request from "supertest";
import { App } from "supertest/types";
import { configureApp, createSwaggerConfig } from "./app.setup";
import { validateEnv } from "./common/config/env.validation";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter";

class SampleValidationDto {
  @IsEmail()
  email!: string;

  @IsInt()
  @Min(1)
  count!: number;
}

@Controller("validation-test")
class ValidationTestController {
  @Post()
  submit(@Body() body: SampleValidationDto) {
    return {
      received: body,
      isDtoInstance: body instanceof SampleValidationDto,
    };
  }

  @Get("cookie")
  readCookie(@Req() req: Request) {
    return {
      refreshToken:
        typeof req.cookies?.refresh_token === "string"
          ? req.cookies.refresh_token
          : null,
    };
  }
}

describe("configureApp", () => {
  it("sets /api/v1 prefix, filter, ValidationPipe, cookie-parser, CORS, and shutdown hooks", () => {
    const setGlobalPrefix = jest.fn();
    const useGlobalFilters = jest.fn();
    const useGlobalPipes = jest.fn();
    const use = jest.fn();
    const enableCors = jest.fn();
    const enableShutdownHooks = jest.fn();
    const configGet = jest
      .fn()
      .mockReturnValue("http://localhost:5173,http://localhost:8080");
    const get = jest.fn().mockReturnValue({ get: configGet });
    const app = {
      setGlobalPrefix,
      useGlobalFilters,
      useGlobalPipes,
      use,
      enableCors,
      get,
      enableShutdownHooks,
    } as unknown as INestApplication;

    configureApp(app);

    expect(setGlobalPrefix).toHaveBeenCalledWith("api/v1");
    expect(useGlobalFilters).toHaveBeenCalledWith(
      expect.any(AllExceptionsFilter),
    );
    expect(useGlobalPipes).toHaveBeenCalledWith(expect.any(ValidationPipe));
    expect(use).toHaveBeenCalledWith(expect.any(Function));
    expect(get).toHaveBeenCalledWith(ConfigService, { strict: false });
    expect(configGet).toHaveBeenCalledWith("CORS_ORIGIN", { infer: true });
    expect(enableCors).toHaveBeenCalledWith({
      origin: ["http://localhost:5173", "http://localhost:8080"],
      credentials: true,
      methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
    });
    expect(enableShutdownHooks).toHaveBeenCalledTimes(1);
  });
});

describe("createSwaggerConfig", () => {
  it("registers bearer and named refresh_token cookie security schemes", () => {
    const config = createSwaggerConfig();
    expect(config.components?.securitySchemes).toMatchObject({
      bearer: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
      refresh_token: { type: "apiKey", in: "cookie", name: "refresh_token" },
    });
  });
});

describe("ValidationPipe, CORS, and cookie-parser HTTP boundary", () => {
  let app: INestApplication<App> | undefined;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          validate: validateEnv,
        }),
      ],
      controllers: [ValidationTestController],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it("rejects unknown properties with 400 Bad Request standard error envelope", async () => {
    if (!app) {
      throw new Error("App not initialized");
    }

    const response = await request(app.getHttpServer())
      .post("/api/v1/validation-test")
      .send({ email: "a@b.com", count: 1, extra: "bad" })
      .expect(400);

    expect(response.body).toMatchObject({
      statusCode: 400,
      error: "Bad Request",
      code: "BAD_REQUEST",
      message: "Validation failed",
      path: "/api/v1/validation-test",
    });
    expect(response.body.details).toContain("property extra should not exist");
  });

  it("rejects malformed fields and transforms valid payloads into DTO instances", async () => {
    if (!app) {
      throw new Error("App not initialized");
    }

    const badResponse = await request(app.getHttpServer())
      .post("/api/v1/validation-test")
      .send({ email: "not-an-email", count: 0 })
      .expect(400);

    expect(badResponse.body).toMatchObject({
      statusCode: 400,
      code: "BAD_REQUEST",
      message: "Validation failed",
    });
    expect(Array.isArray(badResponse.body.details)).toBe(true);
    expect(
      (badResponse.body.details as string[]).length,
    ).toBeGreaterThanOrEqual(2);

    const okResponse = await request(app.getHttpServer())
      .post("/api/v1/validation-test")
      .send({ email: "user@booking.local", count: 2 })
      .expect(201);

    expect(okResponse.body).toEqual({
      received: { email: "user@booking.local", count: 2 },
      isDtoInstance: true,
    });
  });

  it("allows credentialed requests from configured CORS_ORIGIN and rejects untrusted origins", async () => {
    if (!app) {
      throw new Error("App not initialized");
    }

    const allowedPreflight = await request(app.getHttpServer())
      .options("/api/v1/validation-test/cookie")
      .set("Origin", "http://localhost:5173")
      .set("Access-Control-Request-Method", "GET")
      .expect(204);

    expect(allowedPreflight.headers["access-control-allow-origin"]).toBe(
      "http://localhost:5173",
    );
    expect(allowedPreflight.headers["access-control-allow-credentials"]).toBe(
      "true",
    );

    const disallowed = await request(app.getHttpServer())
      .get("/api/v1/validation-test/cookie")
      .set("Origin", "https://evil.example")
      .expect(200);

    expect(disallowed.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("parses Cookie headers via cookie-parser onto req.cookies", async () => {
    if (!app) {
      throw new Error("App not initialized");
    }

    const response = await request(app.getHttpServer())
      .get("/api/v1/validation-test/cookie")
      .set("Cookie", ["refresh_token=sample-cookie-jwt"])
      .expect(200);

    expect(response.body).toEqual({ refreshToken: "sample-cookie-jwt" });
  });
});
