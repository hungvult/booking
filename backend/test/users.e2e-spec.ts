import { jest } from "@jest/globals";
import { INestApplication } from "@nestjs/common";
import { SwaggerModule } from "@nestjs/swagger";
import { Test, TestingModule } from "@nestjs/testing";
import { Prisma, Role } from "@prisma/client";
import bcrypt from "bcrypt";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { App } from "supertest/types";
import { AppModule } from "../src/app.module";
import { configureApp, createSwaggerConfig } from "../src/app.setup";
import { PrismaService } from "../src/common/prisma/prisma.service";
import { UsersService } from "../src/modules/users/users.service";

interface MemoryUser {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface MemoryRefreshToken {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

interface SeedUserInput {
  id?: string;
  email: string;
  passwordHash: string;
  fullName: string;
  role: Role;
  isActive?: boolean;
  createdAt?: Date;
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
  let txQueue: Promise<void> = Promise.resolve();

  const matchesWhere = (
    user: MemoryUser,
    where?: { role?: Role; isActive?: boolean },
  ): boolean => {
    if (where?.role !== undefined && user.role !== where.role) {
      return false;
    }
    if (where?.isActive !== undefined && user.isActive !== where.isActive) {
      return false;
    }
    return true;
  };

  const api = {
    checkConnection: jest
      .fn<() => Promise<void>>()
      .mockResolvedValue(undefined),
    $queryRaw: jest.fn(
      async (strings: TemplateStringsArray, ...values: unknown[]) => {
        const sql = strings.join(" ").replace(/\s+/g, " ").trim();
        if (
          sql.includes("FROM users") &&
          sql.includes(`role = 'ADMIN'::"Role"`) &&
          sql.includes("is_active = true") &&
          sql.includes("FOR NO KEY UPDATE")
        ) {
          const ordered = users.filter(
            (u) => u.role === Role.ADMIN && u.isActive,
          );
          if (sql.includes("ORDER BY id")) {
            ordered.sort((a, b) => a.id.localeCompare(b.id));
          }
          return ordered.map((u) => ({ id: u.id }));
        }
        if (
          sql.includes("FROM users") &&
          sql.includes("WHERE id =") &&
          sql.includes("FOR SHARE")
        ) {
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
        if (sql === "SELECT 1") {
          return [{ "?column?": 1 }];
        }
        throw new Error(
          `Unexpected raw SQL in in-memory Prisma double: ${sql}`,
        );
      },
    ),
    user: {
      findUnique: jest.fn(
        async (args: {
          where: { id?: string; email?: string };
          select?: Record<string, unknown>;
        }) => {
          const found = users.find((u) => {
            if (args.where.id !== undefined) {
              return u.id.toLowerCase() === args.where.id.toLowerCase();
            }
            if (args.where.email !== undefined) {
              return u.email.toLowerCase() === args.where.email.toLowerCase();
            }
            return false;
          });
          return found ? projectFields(found as never, args.select) : null;
        },
      ),
      findMany: jest.fn(
        async (args?: {
          where?: { role?: Role; isActive?: boolean };
          select?: Record<string, unknown>;
          orderBy?: Array<{ createdAt?: "asc" | "desc"; id?: "asc" | "desc" }>;
          skip?: number;
          take?: number;
        }) => {
          const orderClauses = args?.orderBy ?? [
            { createdAt: "desc" },
            { id: "asc" },
          ];
          const filtered = users
            .filter((u) => matchesWhere(u, args?.where))
            .sort((a, b) => {
              for (const clause of orderClauses) {
                const [field, direction] = Object.entries(clause)[0] ?? [];
                if (!field || (direction !== "asc" && direction !== "desc")) {
                  continue;
                }
                const factor = direction === "asc" ? 1 : -1;
                const left = a[field as keyof MemoryUser];
                const right = b[field as keyof MemoryUser];
                if (left instanceof Date && right instanceof Date) {
                  const diff = left.getTime() - right.getTime();
                  if (diff !== 0) return diff * factor;
                } else if (
                  typeof left === "string" &&
                  typeof right === "string"
                ) {
                  const cmp = left.localeCompare(right);
                  if (cmp !== 0) return cmp * factor;
                } else if (
                  typeof left === "boolean" &&
                  typeof right === "boolean" &&
                  left !== right
                ) {
                  return (Number(left) - Number(right)) * factor;
                }
              }
              return 0;
            });
          const skip = args?.skip ?? 0;
          const take = args?.take ?? filtered.length;
          return filtered
            .slice(skip, skip + take)
            .map((u) => projectFields(u as never, args?.select));
        },
      ),
      count: jest.fn(
        async (args?: { where?: { role?: Role; isActive?: boolean } }) =>
          users.filter((u) => matchesWhere(u, args?.where)).length,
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

          const now = new Date();
          const created: MemoryUser = {
            id: randomUUID(),
            email: args.data.email,
            passwordHash: args.data.passwordHash,
            fullName: args.data.fullName,
            role: args.data.role,
            isActive: true,
            createdAt: now,
            updatedAt: now,
          };
          users.push(created);
          return projectFields(created as never, args.select);
        },
      ),
      update: jest.fn(
        async (args: {
          where: { id: string };
          data: { role?: Role; isActive?: boolean };
          select?: Record<string, unknown>;
        }) => {
          const found = users.find(
            (u) => u.id.toLowerCase() === args.where.id.toLowerCase(),
          );
          if (!found) {
            throw new Prisma.PrismaClientKnownRequestError("Record not found", {
              code: "P2025",
              clientVersion: "6.19.3",
            });
          }

          if (args.data.role !== undefined) {
            found.role = args.data.role;
          }
          if (args.data.isActive !== undefined) {
            found.isActive = args.data.isActive;
          }
          found.updatedAt = new Date();
          return projectFields(found as never, args.select);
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
              rt.userId.toLowerCase() !== args.where.userId.toLowerCase()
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
        const prev = txQueue;
        let release!: () => void;
        txQueue = new Promise<void>((resolve) => {
          release = resolve;
        });

        await prev;

        const usersSnapshot = users.map((u) => ({
          ...u,
          createdAt: new Date(u.createdAt),
          updatedAt: new Date(u.updatedAt),
        }));
        const tokensSnapshot = refreshTokens.map((t) => ({
          ...t,
          expiresAt: new Date(t.expiresAt),
          revokedAt: t.revokedAt ? new Date(t.revokedAt) : null,
        }));

        try {
          return await fn(api);
        } catch (error) {
          users = usersSnapshot;
          refreshTokens = tokensSnapshot;
          throw error;
        } finally {
          release();
        }
      },
    ),
    seedUser(input: SeedUserInput): MemoryUser {
      const createdAt = input.createdAt ?? new Date();
      const record: MemoryUser = {
        id: (input.id ?? randomUUID()).toLowerCase(),
        email: input.email.toLowerCase(),
        passwordHash: input.passwordHash,
        fullName: input.fullName,
        role: input.role,
        isActive: input.isActive ?? true,
        createdAt,
        updatedAt: createdAt,
      };
      users.push(record);
      return record;
    },
    getUserById(id: string): MemoryUser | undefined {
      return users.find((u) => u.id.toLowerCase() === id.toLowerCase());
    },
  };

  return api;
}

function extractRefreshCookiePair(setCookieHeader: unknown): string {
  const cookies = Array.isArray(setCookieHeader)
    ? setCookieHeader.map(String)
    : typeof setCookieHeader === "string"
      ? [setCookieHeader]
      : [];
  const raw = cookies.find((cookie) => cookie.startsWith("refresh_token="));
  if (!raw) {
    throw new Error("Missing Set-Cookie refresh_token header");
  }
  return raw.split(";")[0];
}

describe("UsersModule (e2e)", () => {
  const password = "StrongPassword1!";
  let passwordHash: string;
  let app: INestApplication<App> | undefined;
  let prismaDouble: ReturnType<typeof createInMemoryPrisma>;
  let admin1: MemoryUser;
  let admin2: MemoryUser;
  let staff1: MemoryUser;
  let customer1: MemoryUser;
  let inactiveCustomer: MemoryUser;

  async function loginAs(
    email: string,
  ): Promise<{ accessToken: string; refreshCookiePair: string }> {
    if (!app) throw new Error("App not initialized");
    const res = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email, password })
      .expect(200);
    return {
      accessToken: res.body.accessToken as string,
      refreshCookiePair: extractRefreshCookiePair(res.headers["set-cookie"]),
    };
  }

  beforeAll(async () => {
    passwordHash = await bcrypt.hash(password, 11);
  });

  beforeEach(async () => {
    prismaDouble = createInMemoryPrisma();
    admin1 = prismaDouble.seedUser({
      id: "11111111-1111-4111-8111-111111111111",
      email: "admin1@booking.local",
      passwordHash,
      fullName: "Primary Admin",
      role: Role.ADMIN,
      createdAt: new Date("2026-12-01T01:00:00.000Z"),
    });
    admin2 = prismaDouble.seedUser({
      id: "22222222-2222-4222-8222-222222222222",
      email: "admin2@booking.local",
      passwordHash,
      fullName: "Secondary Admin",
      role: Role.ADMIN,
      createdAt: new Date("2026-12-01T02:00:00.000Z"),
    });
    staff1 = prismaDouble.seedUser({
      id: "33333333-3333-4333-8333-333333333333",
      email: "staff1@booking.local",
      passwordHash,
      fullName: "Staff One",
      role: Role.STAFF,
      createdAt: new Date("2026-12-01T03:00:00.000Z"),
    });
    customer1 = prismaDouble.seedUser({
      id: "44444444-4444-4444-8444-444444444444",
      email: "customer1@booking.local",
      passwordHash,
      fullName: "Customer One",
      role: Role.CUSTOMER,
      createdAt: new Date("2026-12-01T04:00:00.000Z"),
    });
    inactiveCustomer = prismaDouble.seedUser({
      id: "55555555-5555-4555-8555-555555555555",
      email: "inactive@booking.local",
      passwordHash,
      fullName: "Inactive Customer",
      role: Role.CUSTOMER,
      isActive: false,
      createdAt: new Date("2026-12-01T04:00:00.000Z"),
    });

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

  it("enforces user:manage RBAC across all /api/v1/users endpoints (401 unauthenticated, 403 CUSTOMER and STAFF)", async () => {
    if (!app) throw new Error("App not initialized");

    const { accessToken: customerToken } = await loginAs(customer1.email);
    const { accessToken: staffToken } = await loginAs(staff1.email);

    await request(app.getHttpServer()).get("/api/v1/users").expect(401);
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${customer1.id}/role`)
      .send({ role: Role.STAFF })
      .expect(401);
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${customer1.id}/status`)
      .send({ isActive: false })
      .expect(401);

    for (const token of [customerToken, staffToken]) {
      const getForbidden = await request(app.getHttpServer())
        .get("/api/v1/users")
        .set("Authorization", `Bearer ${token}`)
        .expect(403);
      expect(getForbidden.body).toMatchObject({
        statusCode: 403,
        error: "Forbidden",
        code: expect.any(String),
        message: expect.any(String),
        details: expect.any(Array),
        timestamp: expect.any(String),
        path: "/api/v1/users",
      });

      const roleForbidden = await request(app.getHttpServer())
        .patch(`/api/v1/users/${customer1.id}/role`)
        .set("Authorization", `Bearer ${token}`)
        .send({ role: Role.STAFF })
        .expect(403);
      expect(roleForbidden.body).toMatchObject({
        statusCode: 403,
        error: "Forbidden",
        code: expect.any(String),
        message: expect.any(String),
        details: expect.any(Array),
        timestamp: expect.any(String),
        path: `/api/v1/users/${customer1.id}/role`,
      });

      const statusForbidden = await request(app.getHttpServer())
        .patch(`/api/v1/users/${customer1.id}/status`)
        .set("Authorization", `Bearer ${token}`)
        .send({ isActive: false })
        .expect(403);
      expect(statusForbidden.body).toMatchObject({
        statusCode: 403,
        error: "Forbidden",
        code: expect.any(String),
        message: expect.any(String),
        details: expect.any(Array),
        timestamp: expect.any(String),
        path: `/api/v1/users/${customer1.id}/status`,
      });
    }
  });

  it("lists users with filtering, deterministic pagination, strict query validation, and zero passwordHash exposure", async () => {
    if (!app) throw new Error("App not initialized");

    const { accessToken: adminToken } = await loginAs(admin1.email);

    const defaultList = await request(app.getHttpServer())
      .get("/api/v1/users")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    expect(defaultList.body.meta).toEqual({
      total: 5,
      page: 1,
      limit: 10,
      totalPages: 1,
    });
    expect(defaultList.body.data).toHaveLength(5);
    // Matching timestamps (customer1 vs inactiveCustomer) tie-break ascending by UUID.
    expect(defaultList.body.data.map((u: { id: string }) => u.id)).toEqual([
      customer1.id,
      inactiveCustomer.id,
      staff1.id,
      admin2.id,
      admin1.id,
    ]);
    for (const user of defaultList.body.data) {
      expect(user).not.toHaveProperty("passwordHash");
      expect(user).toEqual(
        expect.objectContaining({
          id: expect.any(String),
          email: expect.any(String),
          fullName: expect.any(String),
          role: expect.any(String),
          isActive: expect.any(Boolean),
          createdAt: expect.any(String),
          updatedAt: expect.any(String),
        }),
      );
    }

    const filteredRes = await request(app.getHttpServer())
      .get("/api/v1/users?role=CUSTOMER&isActive=false")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);
    expect(filteredRes.body.meta).toEqual({
      total: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
    });
    expect(filteredRes.body.data).toHaveLength(1);
    expect(filteredRes.body.data[0].id).toBe(inactiveCustomer.id);

    const pagedRes = await request(app.getHttpServer())
      .get("/api/v1/users?page=2&limit=2")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);
    expect(pagedRes.body.meta).toEqual({
      total: 5,
      page: 2,
      limit: 2,
      totalPages: 3,
    });
    expect(pagedRes.body.data.map((u: { id: string }) => u.id)).toEqual([
      staff1.id,
      admin2.id,
    ]);

    const emptyFilter = await request(app.getHttpServer())
      .get("/api/v1/users?role=STAFF&isActive=false")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);
    expect(emptyFilter.body).toEqual({
      data: [],
      meta: { total: 0, page: 1, limit: 10, totalPages: 0 },
    });

    for (const invalidQuery of [
      "limit=51",
      "limit=0",
      "page=0",
      "page=1000001",
      "isActive=yes",
      "role=OWNER",
      "extra=1",
    ]) {
      const badQueryRes = await request(app.getHttpServer())
        .get(`/api/v1/users?${invalidQuery}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .expect(400);
      expect(badQueryRes.body).toMatchObject({
        statusCode: 400,
        error: "Bad Request",
        code: expect.any(String),
        message: expect.any(String),
        details: expect.any(Array),
        timestamp: expect.any(String),
        path: "/api/v1/users",
      });
    }
  });

  it("updates user roles with immediate permission enforcement and protects the last active ADMIN", async () => {
    if (!app) throw new Error("App not initialized");

    const { accessToken: admin1Token } = await loginAs(admin1.email);
    const { accessToken: admin2Token } = await loginAs(admin2.email);
    const { accessToken: customerToken } = await loginAs(customer1.email);

    await request(app.getHttpServer())
      .patch("/api/v1/users/not-a-uuid/role")
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({ role: Role.STAFF })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/api/v1/users/${customer1.id}/role`)
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({ role: "OWNER" })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/api/v1/users/${randomUUID()}/role`)
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({ role: Role.STAFF })
      .expect(404)
      .expect(({ body }) => {
        expect(body.code).toBe("USER_NOT_FOUND");
      });

    // Promote CUSTOMER -> STAFF and confirm existing access token reflects STAFF immediately.
    const promoteRes = await request(app.getHttpServer())
      .patch(`/api/v1/users/${customer1.id}/role`)
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({ role: Role.STAFF })
      .expect(200);
    expect(promoteRes.body).toEqual({
      id: customer1.id,
      email: customer1.email,
      fullName: customer1.fullName,
      role: Role.STAFF,
      isActive: true,
    });

    const promotedMe = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${customerToken}`)
      .expect(200);
    expect(promotedMe.body.role).toBe(Role.STAFF);

    // Demote Admin2 while Admin1 remains active -> immediate 403 on Admin2's existing JWT.
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${admin2.id}/role`)
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({ role: Role.STAFF })
      .expect(200);

    await request(app.getHttpServer())
      .get("/api/v1/users")
      .set("Authorization", `Bearer ${admin2Token}`)
      .expect(403);

    // Sole active Admin1 cannot demote to STAFF (even with uppercase path UUID),
    // but idempotent ADMIN update succeeds, and an inactive ADMIN can be demoted.
    const lastAdminDemote = await request(app.getHttpServer())
      .patch(`/api/v1/users/${admin1.id.toUpperCase()}/role`)
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({ role: Role.STAFF })
      .expect(409);
    expect(lastAdminDemote.body).toMatchObject({
      statusCode: 409,
      error: "Conflict",
      code: "LAST_ACTIVE_ADMIN",
      message: expect.any(String),
      details: expect.any(Array),
      timestamp: expect.any(String),
      path: `/api/v1/users/${admin1.id.toUpperCase()}/role`,
    });

    const inactiveAdmin = prismaDouble.seedUser({
      email: "inactive-admin@booking.local",
      passwordHash,
      fullName: "Inactive Admin",
      role: Role.ADMIN,
      isActive: false,
    });
    const demoteInactiveAdmin = await request(app.getHttpServer())
      .patch(`/api/v1/users/${inactiveAdmin.id}/role`)
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({ role: Role.CUSTOMER })
      .expect(200);
    expect(demoteInactiveAdmin.body.role).toBe(Role.CUSTOMER);

    const noopRes = await request(app.getHttpServer())
      .patch(`/api/v1/users/${admin1.id}/role`)
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({ role: Role.ADMIN })
      .expect(200);
    expect(noopRes.body.role).toBe(Role.ADMIN);

    // Promote staff1 -> ADMIN so Admin1 can self-demote cleanly, immediately getting 403.
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${staff1.id}/role`)
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({ role: Role.ADMIN })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/users/${admin1.id}/role`)
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({ role: Role.STAFF })
      .expect(200);

    await request(app.getHttpServer())
      .get("/api/v1/users")
      .set("Authorization", `Bearer ${admin1Token}`)
      .expect(403);
  });

  it("blocks self-deactivation (including uppercase self-UUID), revokes refresh sessions on deactivation, and blocks API/login until reactivated", async () => {
    if (!app) throw new Error("App not initialized");

    const { accessToken: admin1Token } = await loginAs(admin1.email);
    const customerSession = await loginAs(customer1.email);

    await request(app.getHttpServer())
      .patch("/api/v1/users/invalid-uuid/status")
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({ isActive: false })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/api/v1/users/${customer1.id}/status`)
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({ isActive: "false" })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`/api/v1/users/${randomUUID()}/status`)
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({ isActive: false })
      .expect(404)
      .expect(({ body }) => {
        expect(body.code).toBe("USER_NOT_FOUND");
      });

    // Self-deactivation must fail even when target path UUID uses uppercase hex digits.
    const selfDeactivate = await request(app.getHttpServer())
      .patch(`/api/v1/users/${admin1.id.toUpperCase()}/status`)
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({ isActive: false })
      .expect(409);
    expect(selfDeactivate.body.code).toBe("SELF_DEACTIVATION_FORBIDDEN");

    // Deactivate Customer1 -> immediately loses API access and active refresh sessions are revoked.
    const deactivateRes = await request(app.getHttpServer())
      .patch(`/api/v1/users/${customer1.id}/status`)
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({ isActive: false })
      .expect(200);
    expect(deactivateRes.body).toEqual({
      id: customer1.id,
      email: customer1.email,
      fullName: customer1.fullName,
      role: Role.CUSTOMER,
      isActive: false,
    });

    await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${customerSession.accessToken}`)
      .expect(401)
      .expect(({ body }) => {
        expect(body.code).toBe("INVALID_TOKEN");
      });

    const refreshAfterDeactivate = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Cookie", [customerSession.refreshCookiePair])
      .expect(401);
    expect(refreshAfterDeactivate.body.code).toBe("REFRESH_TOKEN_INVALID");
    expect(
      extractRefreshCookiePair(refreshAfterDeactivate.headers["set-cookie"]),
    ).toBe("refresh_token=");

    await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: customer1.email, password })
      .expect(401);

    // Reactivating allows fresh login, while the old revoked refresh cookie stays rejected.
    const reactivateRes = await request(app.getHttpServer())
      .patch(`/api/v1/users/${customer1.id}/status`)
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({ isActive: true })
      .expect(200);
    expect(reactivateRes.body.isActive).toBe(true);

    await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Cookie", [customerSession.refreshCookiePair])
      .expect(401);

    await loginAs(customer1.email);

    // Self-reactivation, reactivating an inactive ADMIN, and deactivating a second active ADMIN
    // work cleanly, cutting off the deactivated admin immediately.
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${admin1.id}/status`)
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({ isActive: true })
      .expect(200);

    const inactiveAdmin = prismaDouble.seedUser({
      email: "dormant-admin@booking.local",
      passwordHash,
      fullName: "Dormant Admin",
      role: Role.ADMIN,
      isActive: false,
    });
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${inactiveAdmin.id}/status`)
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({ isActive: true })
      .expect(200);

    const admin2Session = await loginAs(admin2.email);
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${admin2.id}/status`)
      .set("Authorization", `Bearer ${admin1Token}`)
      .send({ isActive: false })
      .expect(200);

    await request(app.getHttpServer())
      .get("/api/v1/users")
      .set("Authorization", `Bearer ${admin2Session.accessToken}`)
      .expect(401);
    await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Cookie", [admin2Session.refreshCookiePair])
      .expect(401);
  });

  it("serializes concurrent cross-admin demotion and cross-deactivation races under serialized $transaction mock", async () => {
    if (!app) throw new Error("App not initialized");
    const usersService = app.get(UsersService);

    const roleRace = await Promise.allSettled([
      usersService.updateUserRole(admin2.id, { role: Role.STAFF }),
      usersService.updateUserRole(admin1.id, { role: Role.STAFF }),
    ]);

    const roleFulfilled = roleRace.filter((r) => r.status === "fulfilled");
    const roleRejected = roleRace.filter((r) => r.status === "rejected");
    expect(roleFulfilled).toHaveLength(1);
    expect(roleRejected).toHaveLength(1);
    expect((roleRejected[0] as PromiseRejectedResult).reason).toMatchObject({
      status: 409,
      response: { code: "LAST_ACTIVE_ADMIN" },
    });

    // Restore second admin before racing concurrent cross-deactivation.
    const survivingAdmin =
      prismaDouble.getUserById(admin1.id)?.role === Role.ADMIN
        ? admin1.id
        : admin2.id;
    const demotedAdmin = survivingAdmin === admin1.id ? admin2.id : admin1.id;
    await usersService.updateUserRole(demotedAdmin, { role: Role.ADMIN });

    const statusRace = await Promise.allSettled([
      usersService.updateUserStatus(admin2.id, { isActive: false }, admin1.id),
      usersService.updateUserStatus(admin1.id, { isActive: false }, admin2.id),
    ]);

    const statusFulfilled = statusRace.filter((r) => r.status === "fulfilled");
    const statusRejected = statusRace.filter((r) => r.status === "rejected");
    expect(statusFulfilled).toHaveLength(1);
    expect(statusRejected).toHaveLength(1);
    expect((statusRejected[0] as PromiseRejectedResult).reason).toMatchObject({
      status: 409,
      response: { code: "LAST_ACTIVE_ADMIN" },
    });
  });

  it("publishes OpenAPI routes, parameters, schemas, and responses for /api/v1/users endpoints", () => {
    if (!app) throw new Error("App not initialized");

    const document = SwaggerModule.createDocument(app, createSwaggerConfig());
    const paths = document.paths ?? {};

    const listOp = paths["/api/v1/users"]?.get;
    expect(listOp?.security).toEqual([{ bearer: [] }]);
    expect(
      listOp?.parameters?.map((p) =>
        "name" in p ? `${p.in}:${p.name}` : undefined,
      ),
    ).toEqual(
      expect.arrayContaining([
        "query:role",
        "query:isActive",
        "query:page",
        "query:limit",
      ]),
    );
    expect(Object.keys(listOp?.responses ?? {})).toEqual(
      expect.arrayContaining(["200", "400", "401", "403"]),
    );

    const roleOp = paths["/api/v1/users/{id}/role"]?.patch;
    expect(roleOp?.security).toEqual([{ bearer: [] }]);
    expect(
      roleOp?.parameters?.map((p) =>
        "name" in p ? `${p.in}:${p.name}` : undefined,
      ),
    ).toContain("path:id");
    expect(roleOp?.requestBody).toMatchObject({
      content: {
        "application/json": {
          schema: { $ref: "#/components/schemas/UpdateUserRoleDto" },
        },
      },
    });
    expect(Object.keys(roleOp?.responses ?? {})).toEqual(
      expect.arrayContaining(["200", "400", "401", "403", "404", "409"]),
    );

    const statusOp = paths["/api/v1/users/{id}/status"]?.patch;
    expect(statusOp?.security).toEqual([{ bearer: [] }]);
    expect(
      statusOp?.parameters?.map((p) =>
        "name" in p ? `${p.in}:${p.name}` : undefined,
      ),
    ).toContain("path:id");
    expect(statusOp?.requestBody).toMatchObject({
      content: {
        "application/json": {
          schema: { $ref: "#/components/schemas/UpdateUserStatusDto" },
        },
      },
    });
    expect(Object.keys(statusOp?.responses ?? {})).toEqual(
      expect.arrayContaining(["200", "400", "401", "403", "404", "409"]),
    );
  });
});
