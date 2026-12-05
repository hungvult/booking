import { jest } from "@jest/globals";
import { INestApplication } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { SwaggerModule } from "@nestjs/swagger";
import { Test, TestingModule } from "@nestjs/testing";
import { BookingMode, Role } from "@prisma/client";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { App } from "supertest/types";
import { AppModule } from "../src/app.module";
import { configureApp, createSwaggerConfig } from "../src/app.setup";
import { PrismaService } from "../src/common/prisma/prisma.service";

interface MemUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
}

interface MemCategory {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface MemProvider {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface MemService {
  id: string;
  providerId: string;
  categoryId: string;
  name: string;
  description: string | null;
  durationMinutes: number;
  price: number;
  capacity: number;
  bookingMode: BookingMode;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface MemSchedule {
  id: string;
  serviceId: string;
  startTime: Date;
  endTime: Date;
  capacity: number;
  bookedCount: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

function createCatalogPrismaDouble() {
  const users: MemUser[] = [
    {
      id: "11111111-1111-4111-8111-111111111111",
      email: "customer@booking.local",
      fullName: "Sample Customer",
      role: Role.CUSTOMER,
      isActive: true,
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      email: "staff@booking.local",
      fullName: "Booking Staff",
      role: Role.STAFF,
      isActive: true,
    },
  ];
  const categories: MemCategory[] = [];
  const providers: MemProvider[] = [];
  const services: MemService[] = [];
  const schedules: MemSchedule[] = [];

  const attachServiceRelations = (svc: MemService) => ({
    ...svc,
    provider: providers.find((p) => p.id === svc.providerId)!,
    category: categories.find((c) => c.id === svc.categoryId)!,
  });

  const attachScheduleRelations = (slot: MemSchedule) => ({
    ...slot,
    service: attachServiceRelations(
      services.find((s) => s.id === slot.serviceId)!,
    ),
  });

  const api = {
    checkConnection: jest.fn(async () => undefined),
    $queryRaw: jest.fn(async () => []),
    $transaction: jest.fn(async (fn: (tx: typeof api) => Promise<unknown>) =>
      fn(api),
    ),
    user: {
      findUnique: jest.fn(
        async ({ where }: { where: { id: string } }) =>
          users.find((u) => u.id.toLowerCase() === where.id.toLowerCase()) ??
          null,
      ),
    },
    category: {
      findMany: jest.fn(async ({ where }: { where?: { isActive?: boolean } }) =>
        categories.filter(
          (c) => where?.isActive === undefined || c.isActive === where.isActive,
        ),
      ),
      count: jest.fn(
        async ({ where }: { where?: { isActive?: boolean } }) =>
          categories.filter(
            (c) =>
              where?.isActive === undefined || c.isActive === where.isActive,
          ).length,
      ),
      findFirst: jest.fn(
        async ({
          where,
        }: {
          where: {
            id?: string;
            isActive?: boolean;
            NOT?: { id: string };
            OR?: Array<{
              name?: { equals: string };
              slug?: { equals: string };
            }>;
          };
        }) =>
          categories.find((c) => {
            if (where.id && c.id !== where.id) return false;
            if (where.isActive !== undefined && c.isActive !== where.isActive)
              return false;
            if (where.NOT && c.id === where.NOT.id) return false;
            if (where.OR) {
              return where.OR.some(
                (cond) =>
                  (cond.name &&
                    c.name.toLowerCase() === cond.name.equals.toLowerCase()) ||
                  (cond.slug &&
                    c.slug.toLowerCase() === cond.slug.equals.toLowerCase()),
              );
            }
            return true;
          }) ?? null,
      ),
      findUnique: jest.fn(
        async ({ where }: { where: { id: string } }) =>
          categories.find((c) => c.id === where.id) ?? null,
      ),
      create: jest.fn(
        async ({
          data,
        }: {
          data: { name: string; slug: string; isActive: boolean };
        }) => {
          const now = new Date();
          const row: MemCategory = {
            id: randomUUID(),
            ...data,
            createdAt: now,
            updatedAt: now,
          };
          categories.push(row);
          return row;
        },
      ),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<MemCategory>;
        }) => {
          const row = categories.find((c) => c.id === where.id)!;
          Object.assign(row, data, { updatedAt: new Date() });
          return row;
        },
      ),
    },
    provider: {
      findMany: jest.fn(async ({ where }: { where?: { isActive?: boolean } }) =>
        providers.filter(
          (p) => where?.isActive === undefined || p.isActive === where.isActive,
        ),
      ),
      count: jest.fn(
        async ({ where }: { where?: { isActive?: boolean } }) =>
          providers.filter(
            (p) =>
              where?.isActive === undefined || p.isActive === where.isActive,
          ).length,
      ),
      findFirst: jest.fn(
        async ({
          where,
        }: {
          where: {
            id?: string;
            isActive?: boolean;
            NOT?: { id: string };
            name?: { equals: string };
          };
        }) =>
          providers.find((p) => {
            if (where.id && p.id !== where.id) return false;
            if (where.isActive !== undefined && p.isActive !== where.isActive)
              return false;
            if (where.NOT && p.id === where.NOT.id) return false;
            if (where.name) {
              return p.name.toLowerCase() === where.name.equals.toLowerCase();
            }
            return true;
          }) ?? null,
      ),
      findUnique: jest.fn(
        async ({ where }: { where: { id: string } }) =>
          providers.find((p) => p.id === where.id) ?? null,
      ),
      create: jest.fn(
        async ({
          data,
        }: {
          data: {
            name: string;
            address: string | null;
            phone: string | null;
            isActive: boolean;
          };
        }) => {
          const now = new Date();
          const row: MemProvider = {
            id: randomUUID(),
            ...data,
            createdAt: now,
            updatedAt: now,
          };
          providers.push(row);
          return row;
        },
      ),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<MemProvider>;
        }) => {
          const row = providers.find((p) => p.id === where.id)!;
          Object.assign(row, data, { updatedAt: new Date() });
          return row;
        },
      ),
    },
    service: {
      findMany: jest.fn(
        async ({
          where,
        }: {
          where?: {
            isActive?: boolean;
            provider?: { isActive?: boolean };
            category?: { isActive?: boolean };
            bookingMode?: BookingMode;
          };
        }) =>
          services.map(attachServiceRelations).filter((s) => {
            if (where?.isActive !== undefined && s.isActive !== where.isActive)
              return false;
            if (
              where?.provider?.isActive !== undefined &&
              s.provider.isActive !== where.provider.isActive
            )
              return false;
            if (
              where?.category?.isActive !== undefined &&
              s.category.isActive !== where.category.isActive
            )
              return false;
            if (where?.bookingMode && s.bookingMode !== where.bookingMode)
              return false;
            return true;
          }),
      ),
      count: jest.fn(
        async ({
          where,
        }: {
          where?: {
            isActive?: boolean;
            provider?: { isActive?: boolean };
            category?: { isActive?: boolean };
          };
        }) =>
          services.map(attachServiceRelations).filter((s) => {
            if (where?.isActive !== undefined && s.isActive !== where.isActive)
              return false;
            if (
              where?.provider?.isActive !== undefined &&
              s.provider.isActive !== where.provider.isActive
            )
              return false;
            if (
              where?.category?.isActive !== undefined &&
              s.category.isActive !== where.category.isActive
            )
              return false;
            return true;
          }).length,
      ),
      findFirst: jest.fn(
        async ({
          where,
        }: {
          where: {
            id?: string;
            providerId?: string;
            name?: { equals: string };
            isActive?: boolean;
            NOT?: { id: string };
          };
        }) => {
          const match = services.find((s) => {
            if (where.id && s.id !== where.id) return false;
            if (where.providerId && s.providerId !== where.providerId)
              return false;
            if (
              where.name &&
              s.name.toLowerCase() !== where.name.equals.toLowerCase()
            )
              return false;
            if (where.isActive !== undefined && s.isActive !== where.isActive)
              return false;
            if (where.NOT && s.id === where.NOT.id) return false;
            return true;
          });
          if (!match) return null;
          const full = attachServiceRelations(match);
          if (
            where.isActive &&
            (!full.provider.isActive || !full.category.isActive)
          )
            return null;
          return {
            ...full,
            schedules: schedules.filter(
              (slot) => slot.serviceId === match.id && slot.isActive,
            ),
          };
        },
      ),
      findUnique: jest.fn(
        async ({ where }: { where: { id: string } }) =>
          services.find((s) => s.id === where.id) ?? null,
      ),
      create: jest.fn(
        async ({
          data,
        }: {
          data: Omit<MemService, "id" | "createdAt" | "updatedAt">;
        }) => {
          const now = new Date();
          const row: MemService = {
            id: randomUUID(),
            ...data,
            createdAt: now,
            updatedAt: now,
          };
          services.push(row);
          return attachServiceRelations(row);
        },
      ),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<MemService>;
        }) => {
          const row = services.find((s) => s.id === where.id)!;
          Object.assign(row, data, { updatedAt: new Date() });
          return attachServiceRelations(row);
        },
      ),
    },
    schedule: {
      findMany: jest.fn(
        async ({
          where,
        }: {
          where?: { isActive?: boolean; serviceId?: string };
        }) =>
          schedules.map(attachScheduleRelations).filter((slot) => {
            if (
              where?.isActive !== undefined &&
              slot.isActive !== where.isActive
            )
              return false;
            if (where?.serviceId && slot.serviceId !== where.serviceId)
              return false;
            return true;
          }),
      ),
      count: jest.fn(
        async ({
          where,
        }: {
          where?: { isActive?: boolean; serviceId?: string };
        }) =>
          schedules.filter((slot) => {
            if (
              where?.isActive !== undefined &&
              slot.isActive !== where.isActive
            )
              return false;
            if (where?.serviceId && slot.serviceId !== where.serviceId)
              return false;
            return true;
          }).length,
      ),
      findFirst: jest.fn(
        async ({ where }: { where: { id: string; isActive?: boolean } }) => {
          const row = schedules.find(
            (slot) =>
              slot.id === where.id &&
              (where.isActive === undefined ||
                slot.isActive === where.isActive),
          );
          return row ? attachScheduleRelations(row) : null;
        },
      ),
      findUnique: jest.fn(
        async ({ where }: { where: { id: string } }) =>
          schedules.find((slot) => slot.id === where.id) ?? null,
      ),
      create: jest.fn(
        async ({
          data,
        }: {
          data: Omit<MemSchedule, "id" | "createdAt" | "updatedAt">;
        }) => {
          const now = new Date();
          const row: MemSchedule = {
            id: randomUUID(),
            ...data,
            createdAt: now,
            updatedAt: now,
          };
          schedules.push(row);
          return attachScheduleRelations(row);
        },
      ),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<MemSchedule>;
        }) => {
          const row = schedules.find((slot) => slot.id === where.id)!;
          Object.assign(row, data, { updatedAt: new Date() });
          return attachScheduleRelations(row);
        },
      ),
    },
  };

  return api;
}

describe("Catalog & Schedules HTTP/RBAC/Swagger (e2e)", () => {
  const jwtService = new JwtService();
  let app: INestApplication<App> | undefined;
  let customerToken: string;
  let staffToken: string;

  beforeEach(async () => {
    const prismaDouble = createCatalogPrismaDouble();
    const secret = process.env.JWT_ACCESS_SECRET ?? "";

    customerToken = await jwtService.signAsync(
      { sub: "11111111-1111-4111-8111-111111111111", type: "access" },
      { secret, expiresIn: "15m" },
    );
    staffToken = await jwtService.signAsync(
      { sub: "22222222-2222-4222-8222-222222222222", type: "access" },
      { secret, expiresIn: "15m" },
    );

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

  it("builds valid Swagger OpenAPI paths for Categories, Providers, Services, and Schedules", () => {
    if (!app) throw new Error("App not initialized");
    const doc = SwaggerModule.createDocument(app, createSwaggerConfig());
    expect(doc.paths["/api/v1/categories"]).toBeDefined();
    expect(doc.paths["/api/v1/providers"]).toBeDefined();
    expect(doc.paths["/api/v1/services"]).toBeDefined();
    expect(doc.paths["/api/v1/schedules"]).toBeDefined();
  });

  it("enforces RBAC on catalog/schedule authoring and executes end-to-end CRUD + public visibility", async () => {
    if (!app) throw new Error("App not initialized");
    const server = app.getHttpServer();

    await request(server)
      .post("/api/v1/categories")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ name: "Fitness" })
      .expect(403);

    const catRes = await request(server)
      .post("/api/v1/categories")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ name: "Gym theo buổi" })
      .expect(201);
    expect(catRes.body.slug).toBe("gym-theo-buoi");

    const provRes = await request(server)
      .post("/api/v1/providers")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ name: "Central Pavilion", address: "12 Nguyen Hue" })
      .expect(201);

    const svcRes = await request(server)
      .post("/api/v1/services")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({
        providerId: provRes.body.id,
        categoryId: catRes.body.id,
        name: "Strength Circuit",
        durationMinutes: 60,
        price: 150000,
        capacity: 10,
        bookingMode: BookingMode.SHARED_ONLY,
      })
      .expect(201);

    await request(server)
      .patch(`/api/v1/services/${svcRes.body.id}`)
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ providerId: provRes.body.id })
      .expect(400);

    const slotRes = await request(server)
      .post("/api/v1/schedules")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({
        serviceId: svcRes.body.id,
        startTime: "2027-01-15T09:00:00.000Z",
      })
      .expect(201);
    expect(slotRes.body.endTime).toBe("2027-01-15T10:00:00.000Z");
    expect(slotRes.body.remainingSeats).toBe(10);
    expect(slotRes.body.availability).toBe("OPEN");

    await request(server)
      .patch(`/api/v1/schedules/${slotRes.body.id}`)
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ serviceId: svcRes.body.id })
      .expect(400);

    const publicServices = await request(server)
      .get("/api/v1/services")
      .expect(200);
    expect(publicServices.body.data).toHaveLength(1);

    await request(server)
      .patch(`/api/v1/services/${svcRes.body.id}/status`)
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ isActive: false })
      .expect(200);

    const afterDeactivate = await request(server)
      .get("/api/v1/services")
      .expect(200);
    expect(afterDeactivate.body.data).toHaveLength(0);
  });
});
