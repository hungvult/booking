import { jest } from "@jest/globals";
import { INestApplication } from "@nestjs/common";
import { SwaggerModule } from "@nestjs/swagger";
import { Test, TestingModule } from "@nestjs/testing";
import { Prisma, Role } from "@prisma/client";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { App } from "supertest/types";
import { AppModule } from "../src/app.module";
import { configureApp, createSwaggerConfig } from "../src/app.setup";
import { PrismaService } from "../src/common/prisma/prisma.service";

interface MemoryUser {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  role: Role;
  isActive: boolean;
}

interface MemoryRefreshToken {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

function projectFields<T extends Record<string, unknown>>(
  record: T,
  select?: Record<string, unknown>,
): Record<string, unknown> {
  if (!select) return { ...record };
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(select)) {
    if (value === true) {
      output[key] = record[key];
    }
  }
  return output;
}

function createInMemoryPrisma() {
  let users: MemoryUser[] = [];
  let refreshTokens: MemoryRefreshToken[] = [];

  const api = {
    checkConnection: jest
      .fn<() => Promise<void>>()
      .mockResolvedValue(undefined),
    $queryRaw: jest.fn(
      async (strings: TemplateStringsArray, ...values: unknown[]) => {
        const sql = strings.join(" ");
        if (sql.includes("WHERE id =") && sql.includes("FOR SHARE")) {
          const userId = typeof values[0] === "string" ? values[0] : "";
          const found = users.find(
            (u) => u.id.toLowerCase() === userId.toLowerCase(),
          );
          return found
            ? [
                {
                  id: found.id,
                  email: found.email,
                  fullName: found.fullName,
                  role: found.role,
                  isActive: found.isActive,
                },
              ]
            : [];
        }
        return [];
      },
    ),
    user: {
      findUnique: jest.fn(
        async (args: {
          where: { id?: string; email?: string };
          select?: Record<string, unknown>;
        }) => {
          const found = users.find((u) => {
            if (args.where.id !== undefined) return u.id === args.where.id;
            if (args.where.email !== undefined) {
              return u.email.toLowerCase() === args.where.email.toLowerCase();
            }
            return false;
          });
          return found ? projectFields(found as never, args.select) : null;
        },
      ),
      create: jest.fn(
        async (args: {
          data: {
            email: string;
            passwordHash: string;
            fullName: string;
            role: Role;
          };
          select?: Record<string, unknown>;
        }) => {
          const exists = users.some(
            (u) => u.email.toLowerCase() === args.data.email.toLowerCase(),
          );
          if (exists) {
            throw new Prisma.PrismaClientKnownRequestError(
              "Unique constraint failed",
              {
                code: "P2002",
                clientVersion: "6.19.3",
              },
            );
          }

          const created: MemoryUser = {
            id: randomUUID(),
            email: args.data.email,
            passwordHash: args.data.passwordHash,
            fullName: args.data.fullName,
            role: args.data.role,
            isActive: true,
          };
          users.push(created);
          return projectFields(created as never, args.select);
        },
      ),
    },
    refreshToken: {
      findUnique: jest.fn(
        async (args: {
          where: { tokenHash: string };
          select?: Record<string, unknown>;
        }) => {
          const token = refreshTokens.find(
            (rt) => rt.tokenHash === args.where.tokenHash,
          );
          if (!token) return null;

          const base = projectFields(token as never, args.select);
          const userSelect = args.select?.user as
            { select?: Record<string, unknown> } | undefined;
          if (userSelect) {
            const owner = users.find((u) => u.id === token.userId);
            base.user = owner
              ? projectFields(owner as never, userSelect.select)
              : null;
          }
          return base;
        },
      ),
      create: jest.fn(
        async (args: {
          data: { userId: string; tokenHash: string; expiresAt: Date };
        }) => {
          const created: MemoryRefreshToken = {
            id: randomUUID(),
            userId: args.data.userId,
            tokenHash: args.data.tokenHash,
            expiresAt: args.data.expiresAt,
            revokedAt: null,
          };
          refreshTokens.push(created);
          return created;
        },
      ),
      updateMany: jest.fn(
        async (args: {
          where: {
            id?: string;
            userId?: string;
            tokenHash?: string;
            revokedAt?: Date | null;
          };
          data: { revokedAt: Date };
        }) => {
          let count = 0;
          for (const rt of refreshTokens) {
            if (args.where.id !== undefined && rt.id !== args.where.id) {
              continue;
            }
            if (
              args.where.userId !== undefined &&
              rt.userId !== args.where.userId
            ) {
              continue;
            }
            if (
              args.where.tokenHash !== undefined &&
              rt.tokenHash !== args.where.tokenHash
            ) {
              continue;
            }
            if (
              args.where.revokedAt !== undefined &&
              rt.revokedAt !== args.where.revokedAt
            ) {
              continue;
            }
            rt.revokedAt = args.data.revokedAt;
            count += 1;
          }
          return { count };
        },
      ),
    },
    $transaction: jest.fn(
      async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
        const usersSnapshot = users.map((u) => ({ ...u }));
        const tokensSnapshot = refreshTokens.map((t) => ({ ...t }));
        try {
          return await fn(api);
        } catch (error) {
          users = usersSnapshot;
          refreshTokens = tokensSnapshot;
          throw error;
        }
      },
    ),
    deactivateUser(email: string): void {
      const target = users.find(
        (u) => u.email.toLowerCase() === email.toLowerCase(),
      );
      if (target) {
        target.isActive = false;
      }
    },
  };

  return api;
}

function extractRefreshCookieHeader(setCookieHeader: unknown): string {
  const cookies = Array.isArray(setCookieHeader)
    ? setCookieHeader.map(String)
    : typeof setCookieHeader === "string"
      ? [setCookieHeader]
      : [];
  const raw = cookies.find((cookie) => cookie.startsWith("refresh_token="));
  if (!raw) {
    throw new Error("Missing Set-Cookie refresh_token header");
  }
  return raw;
}

describe("AuthModule (e2e)", () => {
  let app: INestApplication<App> | undefined;
  let prismaDouble: ReturnType<typeof createInMemoryPrisma>;

  beforeEach(async () => {
    prismaDouble = createInMemoryPrisma();
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaDouble)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it("handles register, duplicate 409, login, /me, refresh rotation, reuse revocation, logout, and CORS", async () => {
    if (!app) throw new Error("App not initialized");

    // Register -> 201 + HttpOnly cookie + credentialed CORS header
    const registerRes = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .set("Origin", "http://localhost:5173")
      .send({
        email: "  Alex@Booking.Local ",
        password: "StrongPassword1!",
        fullName: "  Alex Nguyen  ",
      })
      .expect(201);

    expect(registerRes.headers["access-control-allow-origin"]).toBe(
      "http://localhost:5173",
    );
    expect(registerRes.headers["access-control-allow-credentials"]).toBe(
      "true",
    );

    const registerCookie = extractRefreshCookieHeader(
      registerRes.headers["set-cookie"],
    );
    expect(registerCookie).toContain("HttpOnly");
    expect(registerCookie).toContain("SameSite=Lax");
    expect(registerCookie).toContain("Path=/api/v1/auth");
    expect(registerCookie).not.toContain("; Secure");

    expect(registerRes.body.user).toEqual({
      id: expect.any(String),
      email: "alex@booking.local",
      fullName: "Alex Nguyen",
      role: Role.CUSTOMER,
      permissions: [
        "service:read",
        "provider:read",
        "schedule:read",
        "booking:create",
        "booking:read_own",
        "booking:cancel_own",
      ],
    });
    expect(typeof registerRes.body.accessToken).toBe("string");
    expect("passwordHash" in registerRes.body.user).toBe(false);

    // Case-insensitive duplicate register -> 409 EMAIL_ALREADY_EXISTS
    const duplicateRes = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({
        email: "ALEX@booking.local",
        password: "StrongPassword1!",
        fullName: "Alex Clone",
      })
      .expect(409);
    expect(duplicateRes.body).toMatchObject({
      statusCode: 409,
      code: "EMAIL_ALREADY_EXISTS",
    });

    // Disallowed origin omits Allow-Origin
    const evilOriginRes = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .set("Origin", "https://evil.example")
      .send({
        email: "alex@booking.local",
        password: "StrongPassword1!",
      })
      .expect(200);
    expect(
      evilOriginRes.headers["access-control-allow-origin"],
    ).toBeUndefined();

    // Login wrong password -> 401 INVALID_CREDENTIALS
    const badLoginRes = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({
        email: "alex@booking.local",
        password: "WrongPassword!",
      })
      .expect(401);
    expect(badLoginRes.body).toMatchObject({
      statusCode: 401,
      code: "INVALID_CREDENTIALS",
    });

    // Login success -> 200 + cookie, then GET /me
    const loginRes = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({
        email: "alex@booking.local",
        password: "StrongPassword1!",
      })
      .expect(200);
    const loginCookiePair = extractRefreshCookieHeader(
      loginRes.headers["set-cookie"],
    ).split(";")[0];
    const accessToken = loginRes.body.accessToken as string;

    const meRes = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);
    expect(meRes.body).toEqual(registerRes.body.user);

    // Refresh rotates cookie cleanly
    const refreshRes = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Cookie", [loginCookiePair])
      .expect(200);
    const rotatedCookiePair = extractRefreshCookieHeader(
      refreshRes.headers["set-cookie"],
    ).split(";")[0];
    expect(typeof refreshRes.body.accessToken).toBe("string");
    expect(rotatedCookiePair).not.toBe(loginCookiePair);

    // Replaying replaced cookie triggers 401 REFRESH_TOKEN_INVALID and revokes entire session family
    const replayRes = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Cookie", [loginCookiePair])
      .expect(401);
    expect(replayRes.body).toMatchObject({
      statusCode: 401,
      code: "REFRESH_TOKEN_INVALID",
    });
    expect(
      extractRefreshCookieHeader(replayRes.headers["set-cookie"]),
    ).toContain("refresh_token=;");

    const victimRes = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Cookie", [rotatedCookiePair])
      .expect(401);
    expect(victimRes.body).toMatchObject({
      statusCode: 401,
      code: "REFRESH_TOKEN_INVALID",
    });
    expect(
      extractRefreshCookieHeader(victimRes.headers["set-cookie"]),
    ).toContain("refresh_token=;");

    // Re-login then logout -> 204 clears cookie and revokes active token
    const reloginRes = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({
        email: "alex@booking.local",
        password: "StrongPassword1!",
      })
      .expect(200);
    const activePair = extractRefreshCookieHeader(
      reloginRes.headers["set-cookie"],
    ).split(";")[0];
    const activeAccess = reloginRes.body.accessToken as string;

    await request(app.getHttpServer()).post("/api/v1/auth/logout").expect(401);

    const logoutRes = await request(app.getHttpServer())
      .post("/api/v1/auth/logout")
      .set("Authorization", `Bearer ${activeAccess}`)
      .set("Cookie", [activePair])
      .expect(204);
    const clearedCookie = extractRefreshCookieHeader(
      logoutRes.headers["set-cookie"],
    );
    expect(clearedCookie).toContain("refresh_token=;");

    await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Cookie", [activePair])
      .expect(401);

    // Deactivated user cannot login or call /me
    prismaDouble.deactivateUser("alex@booking.local");
    const inactiveLoginRes = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({
        email: "alex@booking.local",
        password: "StrongPassword1!",
      })
      .expect(401);
    expect(inactiveLoginRes.body).toMatchObject({
      statusCode: 401,
      code: "USER_INACTIVE",
    });
    await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${activeAccess}`)
      .expect(401);
  });

  it("publishes valid Swagger OpenAPI security schemes matching AuthController decorators", () => {
    if (!app) throw new Error("App not initialized");

    const document = SwaggerModule.createDocument(app, createSwaggerConfig());
    const schemes = Object.keys(document.components?.securitySchemes ?? {});
    expect(schemes).toEqual(
      expect.arrayContaining(["bearer", "refresh_token"]),
    );

    const paths = document.paths ?? {};
    for (const pathItem of Object.values(paths)) {
      for (const op of Object.values(pathItem ?? {})) {
        if (op && typeof op === "object" && "security" in op) {
          const securityList =
            (op as { security?: Array<Record<string, unknown>> }).security ??
            [];
          for (const requirement of securityList) {
            for (const schemeName of Object.keys(requirement)) {
              expect(schemes).toContain(schemeName);
            }
          }
        }
      }
    }

    expect(paths["/api/v1/auth/refresh"]?.post?.security).toEqual([
      { refresh_token: [] },
    ]);
    expect(paths["/api/v1/auth/logout"]?.post?.security).toEqual([
      { bearer: [] },
    ]);
    expect(paths["/api/v1/auth/me"]?.get?.security).toEqual([{ bearer: [] }]);
  });
});
