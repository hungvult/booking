import { jest } from "@jest/globals";
import { INestApplication } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { SwaggerModule } from "@nestjs/swagger";
import { Test, TestingModule } from "@nestjs/testing";
import { BookingMode, Prisma, Role } from "@prisma/client";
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

function notFoundPrismaError(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError("Record not found", {
    code: "P2025",
    clientVersion: "6.19.3",
  });
}

function paginate<T>(rows: T[], skip = 0, take = rows.length): T[] {
  return rows.slice(skip, skip + take);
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

  const filterCategories = (where?: {
    isActive?: boolean;
    OR?: Array<{ name?: { contains: string }; slug?: { contains: string } }>;
  }) =>
    categories.filter((c) => {
      if (where?.isActive !== undefined && c.isActive !== where.isActive)
        return false;
      if (where?.OR) {
        const needle = (
          where.OR[0]?.name?.contains ??
          where.OR[1]?.slug?.contains ??
          ""
        ).toLowerCase();
        return (
          c.name.toLowerCase().includes(needle) ||
          c.slug.toLowerCase().includes(needle)
        );
      }
      return true;
    });

  const filterProviders = (where?: {
    isActive?: boolean;
    OR?: Array<{ name?: { contains: string }; address?: { contains: string } }>;
  }) =>
    providers.filter((p) => {
      if (where?.isActive !== undefined && p.isActive !== where.isActive)
        return false;
      if (where?.OR) {
        const needle = (
          where.OR[0]?.name?.contains ??
          where.OR[1]?.address?.contains ??
          ""
        ).toLowerCase();
        return (
          p.name.toLowerCase().includes(needle) ||
          (p.address ?? "").toLowerCase().includes(needle)
        );
      }
      return true;
    });

  const filterServices = (where?: {
    isActive?: boolean;
    categoryId?: string;
    providerId?: string;
    bookingMode?: BookingMode;
    price?: { gte?: number; lte?: number };
    provider?: { isActive?: boolean };
    category?: { isActive?: boolean; slug?: { equals: string } };
    OR?: Array<{ name?: { contains: string } }>;
  }) =>
    services.map(attachServiceRelations).filter((s) => {
      if (where?.isActive !== undefined && s.isActive !== where.isActive)
        return false;
      if (where?.categoryId && s.categoryId !== where.categoryId) return false;
      if (where?.providerId && s.providerId !== where.providerId) return false;
      if (where?.bookingMode && s.bookingMode !== where.bookingMode)
        return false;
      if (where?.price?.gte !== undefined && s.price < where.price.gte)
        return false;
      if (where?.price?.lte !== undefined && s.price > where.price.lte)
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
      if (
        where?.category?.slug &&
        s.category.slug.toLowerCase() !==
          where.category.slug.equals.toLowerCase()
      )
        return false;
      if (where?.OR) {
        const needle = (where.OR[0]?.name?.contains ?? "").toLowerCase();
        return (
          s.name.toLowerCase().includes(needle) ||
          (s.description ?? "").toLowerCase().includes(needle) ||
          s.provider.name.toLowerCase().includes(needle) ||
          s.category.name.toLowerCase().includes(needle)
        );
      }
      return true;
    });

  const filterSchedules = (where?: {
    isActive?: boolean;
    serviceId?: string;
    startTime?: { gt?: Date; gte?: Date; lte?: Date };
    service?: {
      isActive?: boolean;
      providerId?: string;
      provider?: { isActive?: boolean };
      category?: { isActive?: boolean };
    };
  }) =>
    schedules.map(attachScheduleRelations).filter((slot) => {
      if (where?.isActive !== undefined && slot.isActive !== where.isActive)
        return false;
      if (where?.serviceId && slot.serviceId !== where.serviceId) return false;
      if (where?.startTime?.gt && slot.startTime <= where.startTime.gt)
        return false;
      if (where?.startTime?.gte && slot.startTime < where.startTime.gte)
        return false;
      if (where?.startTime?.lte && slot.startTime > where.startTime.lte)
        return false;
      if (
        where?.service?.isActive !== undefined &&
        slot.service.isActive !== where.service.isActive
      )
        return false;
      if (
        where?.service?.providerId &&
        slot.service.providerId !== where.service.providerId
      )
        return false;
      if (
        where?.service?.provider?.isActive !== undefined &&
        slot.service.provider.isActive !== where.service.provider.isActive
      )
        return false;
      if (
        where?.service?.category?.isActive !== undefined &&
        slot.service.category.isActive !== where.service.category.isActive
      )
        return false;
      return true;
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
      findMany: jest.fn(
        async (args?: {
          where?: Parameters<typeof filterCategories>[0];
          skip?: number;
          take?: number;
        }) => paginate(filterCategories(args?.where), args?.skip, args?.take),
      ),
      count: jest.fn(
        async (args?: { where?: Parameters<typeof filterCategories>[0] }) =>
          filterCategories(args?.where).length,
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
          const row = categories.find((c) => c.id === where.id);
          if (!row) throw notFoundPrismaError();
          Object.assign(row, data, { updatedAt: new Date() });
          return row;
        },
      ),
    },
    provider: {
      findMany: jest.fn(
        async (args?: {
          where?: Parameters<typeof filterProviders>[0];
          skip?: number;
          take?: number;
        }) => paginate(filterProviders(args?.where), args?.skip, args?.take),
      ),
      count: jest.fn(
        async (args?: { where?: Parameters<typeof filterProviders>[0] }) =>
          filterProviders(args?.where).length,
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
          const row = providers.find((p) => p.id === where.id);
          if (!row) throw notFoundPrismaError();
          Object.assign(row, data, { updatedAt: new Date() });
          return row;
        },
      ),
    },
    service: {
      findMany: jest.fn(
        async (args?: {
          where?: Parameters<typeof filterServices>[0];
          skip?: number;
          take?: number;
        }) => paginate(filterServices(args?.where), args?.skip, args?.take),
      ),
      count: jest.fn(
        async (args?: { where?: Parameters<typeof filterServices>[0] }) =>
          filterServices(args?.where).length,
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
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        const match = services.find((s) => s.id === where.id);
        return match ? attachServiceRelations(match) : null;
      }),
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
          const row = services.find((s) => s.id === where.id);
          if (!row) throw notFoundPrismaError();
          Object.assign(row, data, { updatedAt: new Date() });
          return attachServiceRelations(row);
        },
      ),
    },
    schedule: {
      findMany: jest.fn(
        async (args?: {
          where?: Parameters<typeof filterSchedules>[0];
          skip?: number;
          take?: number;
        }) => paginate(filterSchedules(args?.where), args?.skip, args?.take),
      ),
      count: jest.fn(
        async (args?: { where?: Parameters<typeof filterSchedules>[0] }) =>
          filterSchedules(args?.where).length,
      ),
      findFirst: jest.fn(
        async ({
          where,
        }: {
          where: {
            id: string;
            isActive?: boolean;
            service?: {
              isActive?: boolean;
              provider?: { isActive?: boolean };
              category?: { isActive?: boolean };
            };
          };
        }) => {
          const match = schedules.find(
            (slot) =>
              slot.id === where.id &&
              (where.isActive === undefined ||
                slot.isActive === where.isActive),
          );
          if (!match) return null;
          const full = attachScheduleRelations(match);
          if (
            where.service?.isActive &&
            (!full.service.isActive ||
              !full.service.provider.isActive ||
              !full.service.category.isActive)
          ) {
            return null;
          }
          return full;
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
          const row = schedules.find((slot) => slot.id === where.id);
          if (!row) throw notFoundPrismaError();
          Object.assign(row, data, { updatedAt: new Date() });
          return attachScheduleRelations(row);
        },
      ),
    },
    booking: {
      findFirst: jest.fn(async () => null),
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
    expect(doc.paths["/api/v1/categories/manage"]).toBeDefined();
    expect(doc.paths["/api/v1/providers"]).toBeDefined();
    expect(doc.paths["/api/v1/providers/manage"]).toBeDefined();
    expect(doc.paths["/api/v1/services"]).toBeDefined();
    expect(doc.paths["/api/v1/services/manage"]).toBeDefined();
    expect(doc.paths["/api/v1/schedules"]).toBeDefined();
    expect(doc.paths["/api/v1/schedules/manage"]).toBeDefined();
  });

  it("enforces RBAC on /manage and write routes and supports full CRUD, filters, and soft deactivation", async () => {
    if (!app) throw new Error("App not initialized");
    const server = app.getHttpServer();

    for (const path of [
      "/api/v1/categories/manage",
      "/api/v1/providers/manage",
      "/api/v1/services/manage",
      "/api/v1/schedules/manage",
    ]) {
      await request(server).get(path).expect(401);
      await request(server)
        .get(path)
        .set("Authorization", `Bearer ${customerToken}`)
        .expect(403);
      await request(server)
        .get(path)
        .set("Authorization", `Bearer ${staffToken}`)
        .expect(200);
    }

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

    const renamedCat = await request(server)
      .patch(`/api/v1/categories/${catRes.body.id}`)
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ name: "Strength & Gym" })
      .expect(200);
    expect(renamedCat.body.slug).toBe("strength-gym");

    await request(server)
      .get(`/api/v1/categories/${catRes.body.id}`)
      .expect(200);

    const provRes = await request(server)
      .post("/api/v1/providers")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ name: "Central Pavilion", address: "12 Nguyen Hue" })
      .expect(201);

    await request(server)
      .patch(`/api/v1/providers/${provRes.body.id}`)
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ address: null, phone: "+84 28 3821 0100" })
      .expect(200);

    await request(server)
      .get(`/api/v1/providers/${provRes.body.id}`)
      .expect(200);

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

    await request(server)
      .patch(`/api/v1/services/${svcRes.body.id}`)
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ price: 175000, bookingMode: BookingMode.BOTH })
      .expect(200);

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
      .post("/api/v1/schedules")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({
        serviceId: svcRes.body.id,
        startTime: "2027-01-15T09:00:00",
      })
      .expect(400);

    await request(server)
      .patch(`/api/v1/schedules/${slotRes.body.id}`)
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ serviceId: svcRes.body.id })
      .expect(400);

    const patchedSlot = await request(server)
      .patch(`/api/v1/schedules/${slotRes.body.id}`)
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ capacity: 12 })
      .expect(200);
    expect(patchedSlot.body.remainingSeats).toBe(12);

    const filteredServices = await request(server)
      .get("/api/v1/services")
      .query({
        categorySlug: "strength-gym",
        bookingMode: BookingMode.BOTH,
        minPrice: 150000,
        maxPrice: 200000,
        search: "circuit",
      })
      .expect(200);
    expect(filteredServices.body.data).toHaveLength(1);

    const publicSlot = await request(server)
      .get(`/api/v1/schedules/${slotRes.body.id}`)
      .expect(200);
    expect(publicSlot.body.availability).toBe("OPEN");

    await request(server)
      .patch(`/api/v1/services/${svcRes.body.id}/status`)
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ isActive: false })
      .expect(200);

    await request(server).get(`/api/v1/services/${svcRes.body.id}`).expect(404);
    await request(server)
      .get(`/api/v1/schedules/${slotRes.body.id}`)
      .expect(404);

    const afterDeactivate = await request(server)
      .get("/api/v1/services")
      .expect(200);
    expect(afterDeactivate.body.data).toHaveLength(0);

    const manageServices = await request(server)
      .get("/api/v1/services/manage")
      .set("Authorization", `Bearer ${staffToken}`)
      .query({ isActive: "false" })
      .expect(200);
    expect(manageServices.body.data).toHaveLength(1);

    await request(server)
      .patch("/api/v1/schedules/99999999-9999-4999-8999-999999999999/status")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ isActive: false })
      .expect(404);
  });
});
