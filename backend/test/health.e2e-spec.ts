import { jest } from "@jest/globals";
import { INestApplication } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import request from "supertest";
import { App } from "supertest/types";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/app.setup";
import { PrismaService } from "../src/common/prisma/prisma.service";

describe("HealthController (e2e)", () => {
  const isoUtcRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
  let app: INestApplication<App> | undefined;
  let checkConnection: jest.Mock<() => Promise<void>>;

  beforeEach(async () => {
    checkConnection = jest.fn<() => Promise<void>>();
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({ checkConnection })
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it("GET /api/v1/health returns 200 with no-store header when database is reachable", async () => {
    if (!app) {
      throw new Error("App not initialized");
    }
    checkConnection.mockResolvedValue(undefined);

    const response = await request(app.getHttpServer())
      .get("/api/v1/health")
      .expect(200)
      .expect("Cache-Control", "no-store");

    expect(response.body).toEqual({
      status: "ok",
      database: "up",
      timestamp: expect.stringMatching(isoUtcRegex),
    });
    expect(checkConnection).toHaveBeenCalledTimes(1);
  });

  it("GET /api/v1/health returns 503 standard error envelope with no-store header when database check fails", async () => {
    if (!app) {
      throw new Error("App not initialized");
    }
    checkConnection.mockRejectedValue(new Error("connection refused"));

    const response = await request(app.getHttpServer())
      .get("/api/v1/health")
      .expect(503)
      .expect("Cache-Control", "no-store");

    expect(response.body).toEqual({
      statusCode: 503,
      error: "Service Unavailable",
      code: "DATABASE_UNAVAILABLE",
      message: "Database health check failed",
      details: [],
      timestamp: expect.stringMatching(isoUtcRegex),
      path: "/api/v1/health",
    });
    expect(checkConnection).toHaveBeenCalledTimes(1);
  });

  it("GET /api/v1/unknown-route returns 404 standard error envelope", async () => {
    if (!app) {
      throw new Error("App not initialized");
    }

    const response = await request(app.getHttpServer())
      .get("/api/v1/unknown-route")
      .expect(404);

    expect(response.body).toEqual({
      statusCode: 404,
      error: "Not Found",
      code: "NOT_FOUND",
      message: "Cannot GET /api/v1/unknown-route",
      details: [],
      timestamp: expect.stringMatching(isoUtcRegex),
      path: "/api/v1/unknown-route",
    });
  });

  it("GET /health returns 404 due to /api/v1 global prefix", async () => {
    if (!app) {
      throw new Error("App not initialized");
    }

    await request(app.getHttpServer()).get("/health").expect(404);
  });
});
