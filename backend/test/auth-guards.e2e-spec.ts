import { jest } from "@jest/globals";
import { Controller, Get, INestApplication, Req } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Test, TestingModule } from "@nestjs/testing";
import { Role } from "@prisma/client";
import request from "supertest";
import { App } from "supertest/types";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/app.setup";
import { Public, RequirePermissions } from "../src/common/auth/auth.decorators";
import type { AuthenticatedRequest } from "../src/common/auth/auth.types";
import { PrismaService } from "../src/common/prisma/prisma.service";

@Controller("guard-probe")
class AuthGuardsProbeController {
  @Public()
  @Get("public")
  getPublic() {
    return { ok: true };
  }

  @Get("me")
  getMe(@Req() req: AuthenticatedRequest) {
    return { user: req.user };
  }

  @RequirePermissions("user:manage")
  @Get("admin")
  getAdmin(@Req() req: AuthenticatedRequest) {
    return { adminId: req.user?.id };
  }
}

describe("Global AuthGuardsModule (e2e)", () => {
  const testSecret = "e2e-test-access-secret-at-least-32-chars";
  const userId = "22222222-2222-4222-8222-222222222222";
  const jwtService = new JwtService();

  let app: INestApplication<App> | undefined;
  let previousSecret: string | undefined;
  let findUserUnique: jest.Mock<() => Promise<unknown>>;

  beforeEach(async () => {
    previousSecret = process.env.JWT_ACCESS_SECRET;
    process.env.JWT_ACCESS_SECRET = testSecret;
    findUserUnique = jest.fn<() => Promise<unknown>>();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [AuthGuardsProbeController],
    })
      .overrideProvider(PrismaService)
      .useValue({
        checkConnection: jest.fn(),
        user: { findUnique: findUserUnique },
      })
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
    if (previousSecret === undefined) {
      delete process.env.JWT_ACCESS_SECRET;
    } else {
      process.env.JWT_ACCESS_SECRET = previousSecret;
    }
  });

  it("allows @Public() route without Authorization header", async () => {
    if (!app) throw new Error("App not initialized");

    const response = await request(app.getHttpServer())
      .get("/api/v1/guard-probe/public")
      .expect(200);

    expect(response.body).toEqual({ ok: true });
    expect(findUserUnique).not.toHaveBeenCalled();
  });

  it("enforces JwtAuthGuard on /me (401 missing, 401 refresh/inactive, 200 active)", async () => {
    if (!app) throw new Error("App not initialized");

    const missingRes = await request(app.getHttpServer())
      .get("/api/v1/guard-probe/me")
      .expect(401);
    expect(missingRes.body).toMatchObject({
      statusCode: 401,
      code: "UNAUTHORIZED",
    });

    const refreshToken = await jwtService.signAsync(
      { sub: userId, email: "c@b.local", role: Role.CUSTOMER, type: "refresh" },
      { secret: testSecret, algorithm: "HS256", expiresIn: "15m" },
    );
    const refreshRes = await request(app.getHttpServer())
      .get("/api/v1/guard-probe/me")
      .set("Authorization", `Bearer ${refreshToken}`)
      .expect(401);
    expect(refreshRes.body).toMatchObject({
      statusCode: 401,
      code: "INVALID_TOKEN",
    });

    const accessToken = await jwtService.signAsync(
      { sub: userId, email: "c@b.local", role: Role.CUSTOMER, type: "access" },
      { secret: testSecret, algorithm: "HS256", expiresIn: "15m" },
    );

    findUserUnique.mockResolvedValueOnce({
      id: userId,
      email: "c@b.local",
      role: Role.CUSTOMER,
      isActive: false,
    });
    const inactiveRes = await request(app.getHttpServer())
      .get("/api/v1/guard-probe/me")
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(401);
    expect(inactiveRes.body).toMatchObject({
      statusCode: 401,
      code: "INVALID_TOKEN",
    });

    findUserUnique.mockResolvedValueOnce({
      id: userId,
      email: "c@b.local",
      role: Role.CUSTOMER,
      isActive: true,
    });
    const okRes = await request(app.getHttpServer())
      .get("/api/v1/guard-probe/me")
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);
    expect(okRes.body).toMatchObject({
      user: {
        id: userId,
        email: "c@b.local",
        role: Role.CUSTOMER,
      },
    });
  });

  it("runs JwtAuthGuard before PermissionsGuard (403 CUSTOMER -> 200 ADMIN via live DB role)", async () => {
    if (!app) throw new Error("App not initialized");

    const accessToken = await jwtService.signAsync(
      { sub: userId, email: "c@b.local", role: Role.CUSTOMER, type: "access" },
      { secret: testSecret, algorithm: "HS256", expiresIn: "15m" },
    );

    findUserUnique.mockResolvedValueOnce({
      id: userId,
      email: "c@b.local",
      role: Role.CUSTOMER,
      isActive: true,
    });
    const forbiddenRes = await request(app.getHttpServer())
      .get("/api/v1/guard-probe/admin")
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(403);
    expect(forbiddenRes.body).toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
    });

    findUserUnique.mockResolvedValueOnce({
      id: userId,
      email: "c@b.local",
      role: Role.ADMIN,
      isActive: true,
    });
    const adminRes = await request(app.getHttpServer())
      .get("/api/v1/guard-probe/admin")
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);
    expect(adminRes.body).toEqual({ adminId: userId });
  });
});
