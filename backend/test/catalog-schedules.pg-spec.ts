import { INestApplication } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Test, TestingModule } from "@nestjs/testing";
import { BookingMode, Role } from "@prisma/client";
import bcrypt from "bcrypt";
import request from "supertest";
import { App } from "supertest/types";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/app.setup";
import { PrismaService } from "../src/common/prisma/prisma.service";
import { seedBookings, seedCatalogAndSchedules } from "../prisma/seed";

describe("PostgreSQL Catalog & Schedules Integration", () => {
  let moduleRef: TestingModule | undefined;
  let app: INestApplication<App> | undefined;
  let prisma: PrismaService;
  let staffToken: string;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixtureInit(moduleRef);
    await app.init();

    prisma = moduleRef.get(PrismaService);
    const jwtService = new JwtService();
    const passwordHash = await bcrypt.hash("StrongPassword1!", 10);

    await cleanCatalogAndUsers(prisma);

    const staffUser = await prisma.user.create({
      data: {
        email: "pg-catalog-staff@booking.local",
        passwordHash,
        fullName: "PG Catalog Staff",
        role: Role.STAFF,
        isActive: true,
      },
    });

    staffToken = await jwtService.signAsync(
      { sub: staffUser.id, type: "access" },
      { secret: process.env.JWT_ACCESS_SECRET, expiresIn: "15m" },
    );
  });

  beforeEach(async () => {
    await cleanCatalogOnly(prisma);
  });

  afterAll(async () => {
    if (prisma) {
      await cleanCatalogAndUsers(prisma);
    }
    await app?.close();
  });

  it("verifies PostgreSQL btree_gist uuid opclass and schedules_unit_overlap_excl constraint", async () => {
    const opclassRows = await prisma.$queryRaw<Array<{ opcname: string }>>`
      SELECT oc.opcname
      FROM pg_opclass oc
      JOIN pg_am am ON am.oid = oc.opcmethod
      JOIN pg_type t ON t.oid = oc.opcintype
      WHERE am.amname = 'gist'
        AND t.typname = 'uuid'
    `;
    expect(opclassRows.length).toBeGreaterThan(0);

    const constraints = await prisma.$queryRaw<
      Array<{ conname: string; contype: string }>
    >`
      SELECT conname, contype::text AS contype
      FROM pg_constraint
      WHERE conname = 'schedules_unit_overlap_excl'
    `;
    expect(constraints).toEqual([
      { conname: "schedules_unit_overlap_excl", contype: "x" },
    ]);
  });

  it("enforces PostgreSQL functional uniqueness, unit CRUD, GiST overlap rules, and availability", async () => {
    if (!app) throw new Error("App not initialized");
    const server = app.getHttpServer();

    const categoryRes = await request(server)
      .post("/api/v1/categories")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ name: "Wellness & Spa" })
      .expect(201);
    expect(categoryRes.body.slug).toBe("wellness-spa");

    await request(server)
      .post("/api/v1/categories")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ name: "WELLNESS & SPA" })
      .expect(409);

    const renamedCategory = await request(server)
      .patch(`/api/v1/categories/${categoryRes.body.id}`)
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ name: "Botanical Spa" })
      .expect(200);
    expect(renamedCategory.body.slug).toBe("botanical-spa");

    const providerRes = await request(server)
      .post("/api/v1/providers")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ name: "Serenity Hub", address: "45 Le Loi" })
      .expect(201);

    await request(server)
      .post("/api/v1/providers")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ name: "serenity hub" })
      .expect(409);

    const serviceRes = await request(server)
      .post("/api/v1/services")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({
        providerId: providerRes.body.id,
        categoryId: categoryRes.body.id,
        name: "Herbal Suite 60m",
        durationMinutes: 60,
        price: 250000,
        capacity: 4,
        bookingMode: BookingMode.BOTH,
      })
      .expect(201);
    expect(serviceRes.body.serviceUnits).toHaveLength(1);
    expect(serviceRes.body.serviceUnits[0].name).toBe("Default");
    const defaultUnitId = serviceRes.body.serviceUnits[0].id as string;

    await request(server)
      .post("/api/v1/services")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({
        providerId: providerRes.body.id,
        categoryId: categoryRes.body.id,
        name: "HERBAL SUITE 60M",
        durationMinutes: 60,
        price: 250000,
        capacity: 4,
        bookingMode: BookingMode.BOTH,
      })
      .expect(409);

    // Case-insensitive functional unique index on service_units(service_id, LOWER(name))
    const dupUnitRes = await request(server)
      .post(`/api/v1/services/${serviceRes.body.id}/units`)
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ name: "DEFAULT" })
      .expect(409);
    expect(dupUnitRes.body.code).toBe("SERVICE_UNIT_ALREADY_EXISTS");

    const unit2Res = await request(server)
      .post(`/api/v1/services/${serviceRes.body.id}/units`)
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ name: "Suite 2" })
      .expect(201);

    const baseMs = Date.now() + 48 * 60 * 60 * 1000;
    const futureStart = new Date(baseMs).toISOString();
    const overlapStart = new Date(baseMs + 30 * 60 * 1000).toISOString();
    const adjacentStart = new Date(baseMs + 60 * 60 * 1000).toISOString();

    const slot1 = await request(server)
      .post("/api/v1/schedules")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ serviceUnitId: defaultUnitId, startTime: futureStart })
      .expect(201);

    // Same-unit overlap must fail with 409 SCHEDULE_OVERLAP
    const sameUnitOverlap = await request(server)
      .post("/api/v1/schedules")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ serviceUnitId: defaultUnitId, startTime: overlapStart })
      .expect(409);
    expect(sameUnitOverlap.body.code).toBe("SCHEDULE_OVERLAP");

    // Back-to-back [) boundary on the same unit must succeed (201)
    const adjacentSlot = await request(server)
      .post("/api/v1/schedules")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ serviceUnitId: defaultUnitId, startTime: adjacentStart })
      .expect(201);

    // Parallel overlapping schedule across a second unit under the same service must succeed (201)
    const parallelUnitSlot = await request(server)
      .post("/api/v1/schedules")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ serviceUnitId: unit2Res.body.id, startTime: overlapStart })
      .expect(201);

    expect(slot1.body.id).not.toBe(parallelUnitSlot.body.id);

    // Soft-deactivated slot does not block active slots, but reactivation into overlap returns 409 SCHEDULE_OVERLAP
    await request(server)
      .patch(`/api/v1/schedules/${slot1.body.id}/status`)
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ isActive: false })
      .expect(200);

    const replacementSlot = await request(server)
      .post("/api/v1/schedules")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ serviceUnitId: defaultUnitId, startTime: futureStart })
      .expect(201);

    const reactivateConflict = await request(server)
      .patch(`/api/v1/schedules/${slot1.body.id}/status`)
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ isActive: true })
      .expect(409);
    expect(reactivateConflict.body.code).toBe("SCHEDULE_OVERLAP");

    // Direct DB constraint verification for booked_count <= capacity
    await prisma.schedule.update({
      where: { id: replacementSlot.body.id },
      data: { bookedCount: 3 },
    });

    await request(server)
      .patch(`/api/v1/schedules/${replacementSlot.body.id}`)
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ capacity: 2 })
      .expect(400);

    // PATCH time window into an existing active slot on same unit fails with 409 SCHEDULE_OVERLAP
    const patchOverlap = await request(server)
      .patch(`/api/v1/schedules/${adjacentSlot.body.id}`)
      .set("Authorization", `Bearer ${staffToken}`)
      .send({
        startTime: overlapStart,
        endTime: new Date(baseMs + 90 * 60 * 1000).toISOString(),
      })
      .expect(409);
    expect(patchOverlap.body.code).toBe("SCHEDULE_OVERLAP");

    const filteredServices = await request(server)
      .get("/api/v1/services")
      .query({
        categorySlug: "botanical-spa",
        bookingMode: BookingMode.BOTH,
        minPrice: 200000,
        maxPrice: 300000,
        search: "herbal",
      })
      .expect(200);
    expect(filteredServices.body.data).toHaveLength(1);
    expect(filteredServices.body.data[0].id).toBe(serviceRes.body.id);

    const serviceDetail = await request(server)
      .get(`/api/v1/services/${serviceRes.body.id}`)
      .expect(200);
    expect(serviceDetail.body.upcomingSchedules).toHaveLength(3);
    expect(serviceDetail.body.upcomingSchedules[0].remainingSeats).toBe(1);

    const availRes = await request(server)
      .get(`/api/v1/services/${serviceRes.body.id}/availability`)
      .query({
        from: new Date(baseMs - 3_600_000).toISOString(),
        to: new Date(baseMs + 6 * 86_400_000).toISOString(),
      })
      .expect(200);
    expect(availRes.body.serviceUnits).toHaveLength(2);
    expect(availRes.body.slots).toHaveLength(3);
  });

  it("runs seedCatalogAndSchedules and seedBookings idempotently across repeat invocations", async () => {
    const passwordHash = await bcrypt.hash("StrongPassword1!", 10);
    const prevCustomerEmail = process.env.SEED_CUSTOMER_EMAIL;
    const prevStaffEmail = process.env.SEED_STAFF_EMAIL;
    process.env.SEED_CUSTOMER_EMAIL = "pg-seed-customer@booking.local";
    process.env.SEED_STAFF_EMAIL = "pg-catalog-staff@booking.local";

    try {
      await prisma.user.upsert({
        where: { email: "pg-seed-customer@booking.local" },
        update: { isActive: true, role: Role.CUSTOMER },
        create: {
          email: "pg-seed-customer@booking.local",
          passwordHash,
          fullName: "PG Seed Customer",
          role: Role.CUSTOMER,
          isActive: true,
        },
      });

      await seedCatalogAndSchedules(prisma);
      await seedCatalogAndSchedules(prisma);
      await seedBookings(prisma);
      await seedBookings(prisma);

      const [
        categories,
        providers,
        services,
        serviceUnits,
        schedules,
        bookings,
      ] = await Promise.all([
        prisma.category.count(),
        prisma.provider.count(),
        prisma.service.findMany({ select: { bookingMode: true } }),
        prisma.serviceUnit.count(),
        prisma.schedule.count(),
        prisma.booking.count(),
      ]);

      expect(categories).toBe(3);
      expect(providers).toBe(3);
      expect(services).toHaveLength(6);
      expect(new Set(services.map((s) => s.bookingMode))).toEqual(
        new Set([
          BookingMode.SHARED_ONLY,
          BookingMode.EXCLUSIVE_ONLY,
          BookingMode.BOTH,
        ]),
      );
      expect(serviceUnits).toBe(10);
      expect(schedules).toBe(13);
      expect(bookings).toBe(2);
    } finally {
      if (prevCustomerEmail === undefined) {
        delete process.env.SEED_CUSTOMER_EMAIL;
      } else {
        process.env.SEED_CUSTOMER_EMAIL = prevCustomerEmail;
      }
      if (prevStaffEmail === undefined) {
        delete process.env.SEED_STAFF_EMAIL;
      } else {
        process.env.SEED_STAFF_EMAIL = prevStaffEmail;
      }
    }
  });
});

function moduleFixtureInit(moduleRef: TestingModule): INestApplication<App> {
  const application: INestApplication<App> = moduleRef.createNestApplication();
  configureApp(application);
  return application;
}

async function cleanCatalogOnly(prisma: PrismaService): Promise<void> {
  await prisma.booking.deleteMany();
  await prisma.schedule.deleteMany();
  await prisma.serviceUnit.deleteMany();
  await prisma.service.deleteMany();
  await prisma.provider.deleteMany();
  await prisma.category.deleteMany();
}

async function cleanCatalogAndUsers(prisma: PrismaService): Promise<void> {
  await cleanCatalogOnly(prisma);
  await prisma.refreshToken.deleteMany();
  await prisma.user.deleteMany();
}
