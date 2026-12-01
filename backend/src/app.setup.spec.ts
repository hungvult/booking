import { jest } from "@jest/globals";
import {
  Body,
  Controller,
  INestApplication,
  Post,
  ValidationPipe,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { IsEmail, IsInt, Min } from "class-validator";
import request from "supertest";
import { App } from "supertest/types";
import { configureApp } from "./app.setup";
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
}

describe("configureApp", () => {
  it("sets /api/v1 global prefix, registers global exception filter, ValidationPipe, and enables shutdown hooks", () => {
    const setGlobalPrefix = jest.fn();
    const useGlobalFilters = jest.fn();
    const useGlobalPipes = jest.fn();
    const enableShutdownHooks = jest.fn();
    const app = {
      setGlobalPrefix,
      useGlobalFilters,
      useGlobalPipes,
      enableShutdownHooks,
    } as unknown as INestApplication;

    configureApp(app);

    expect(setGlobalPrefix).toHaveBeenCalledWith("api/v1");
    expect(useGlobalFilters).toHaveBeenCalledWith(
      expect.any(AllExceptionsFilter),
    );
    expect(useGlobalPipes).toHaveBeenCalledWith(expect.any(ValidationPipe));
    expect(enableShutdownHooks).toHaveBeenCalledTimes(1);
  });
});

describe("ValidationPipe HTTP boundary", () => {
  let app: INestApplication<App> | undefined;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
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
});
