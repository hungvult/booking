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
import { seedCatalogAndSchedules } from "../prisma/seed";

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

  it("enforces PostgreSQL functional uniqueness, category slug updates, search/price filters, and overlapping slots", async () => {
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

    // Parallel overlapping schedules under the same service must succeed
    const futureStart = new Date(
      Date.now() + 48 * 60 * 60 * 1000,
    ).toISOString();
    const overlapStart = new Date(
      Date.now() + 48.5 * 60 * 60 * 1000,
    ).toISOString();

    const slot1 = await request(server)
      .post("/api/v1/schedules")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ serviceId: serviceRes.body.id, startTime: futureStart })
      .expect(201);

    const slot2 = await request(server)
      .post("/api/v1/schedules")
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ serviceId: serviceRes.body.id, startTime: overlapStart })
      .expect(201);

    expect(slot1.body.id).not.toBe(slot2.body.id);

    // Direct DB constraint verification for booked_count <= capacity
    await prisma.schedule.update({
      where: { id: slot1.body.id },
      data: { bookedCount: 3 },
    });

    await request(server)
      .patch(`/api/v1/schedules/${slot1.body.id}`)
      .set("Authorization", `Bearer ${staffToken}`)
      .send({ capacity: 2 })
      .expect(400);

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
    expect(serviceDetail.body.upcomingSchedules).toHaveLength(2);
    expect(serviceDetail.body.upcomingSchedules[0].remainingSeats).toBe(1);
  });

  it("runs seedCatalogAndSchedules idempotently across repeat invocations", async () => {
    await seedCatalogAndSchedules(prisma);
    await seedCatalogAndSchedules(prisma);

    const [categories, providers, services, schedules] = await Promise.all([
      prisma.category.count(),
      prisma.provider.count(),
      prisma.service.findMany({ select: { bookingMode: true } }),
      prisma.schedule.count(),
    ]);

    expect(categories).toBe(3);
    expect(providers).toBe(3);
    expect(services).toHaveLength(4);
    expect(new Set(services.map((s) => s.bookingMode))).toEqual(
      new Set([
        BookingMode.SHARED_ONLY,
        BookingMode.EXCLUSIVE_ONLY,
        BookingMode.BOTH,
      ]),
    );
    expect(schedules).toBe(7);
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
  await prisma.service.deleteMany();
  await prisma.provider.deleteMany();
  await prisma.category.deleteMany();
}

async function cleanCatalogAndUsers(prisma: PrismaService): Promise<void> {
  await cleanCatalogOnly(prisma);
  await prisma.refreshToken.deleteMany();
  await prisma.user.deleteMany();
}
