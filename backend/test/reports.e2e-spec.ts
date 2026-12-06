import { SwaggerModule } from "@nestjs/swagger";
import { BookingStatus } from "@prisma/client";
import request from "supertest";
import { createSwaggerConfig } from "../src/app.setup";
import {
  ADMIN_ID,
  BookingsReportsE2eContext,
  CUSTOMER_1_ID,
  CUSTOMER_2_ID,
  initBookingsReportsE2eApp,
  SLOT_BOTH_BUYOUT_ID,
  SLOT_EXCLUSIVE_ID,
  SLOT_SHARED_FAR_ID,
  SLOT_SHARED_NEAR_ID,
  STAFF_ID,
} from "./helpers/bookings-reports.double";

describe("Reports & Swagger HTTP/RBAC (e2e)", () => {
  let ctx: BookingsReportsE2eContext | undefined;

  beforeEach(async () => {
    ctx = await initBookingsReportsE2eApp();
  });

  afterEach(async () => {
    await ctx?.app.close();
    ctx = undefined;
  });

  it("exposes all Bookings and Reports OpenAPI paths and operations in Swagger document", () => {
    if (!ctx) throw new Error("App not initialized");
    const doc = SwaggerModule.createDocument(ctx.app, createSwaggerConfig());

    const expectedPaths = [
      "/api/v1/bookings",
      "/api/v1/bookings/me",
      "/api/v1/bookings/me/{id}",
      "/api/v1/bookings/me/{id}/cancel",
      "/api/v1/bookings/{id}",
      "/api/v1/bookings/{id}/confirm",
      "/api/v1/bookings/{id}/reject",
      "/api/v1/bookings/{id}/complete",
      "/api/v1/bookings/{id}/cancel",
      "/api/v1/reports/bookings",
    ];

    for (const path of expectedPaths) {
      expect(doc.paths[path]).toBeDefined();
    }

    expect(doc.paths["/api/v1/bookings"].post).toBeDefined();
    expect(doc.paths["/api/v1/bookings"].get).toBeDefined();
    expect(doc.paths["/api/v1/bookings/me"].get).toBeDefined();
    expect(doc.paths["/api/v1/bookings/me/{id}"].get).toBeDefined();
    expect(doc.paths["/api/v1/bookings/me/{id}/cancel"].patch).toBeDefined();
    expect(doc.paths["/api/v1/bookings/{id}"].get).toBeDefined();
    expect(doc.paths["/api/v1/bookings/{id}/confirm"].patch).toBeDefined();
    expect(doc.paths["/api/v1/bookings/{id}/reject"].patch).toBeDefined();
    expect(doc.paths["/api/v1/bookings/{id}/complete"].patch).toBeDefined();
    expect(doc.paths["/api/v1/bookings/{id}/cancel"].patch).toBeDefined();
    expect(doc.paths["/api/v1/reports/bookings"].get).toBeDefined();
  });

  it("enforces RBAC on GET /api/v1/reports/bookings (401 unauthenticated, 403 customer, 200 staff and admin)", async () => {
    if (!ctx) throw new Error("App not initialized");
    const server = ctx.app.getHttpServer();

    await request(server).get("/api/v1/reports/bookings").expect(401);
    await request(server)
      .get("/api/v1/reports/bookings")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .expect(403);
    await request(server)
      .get("/api/v1/reports/bookings")
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .expect(200);
    await request(server)
      .get("/api/v1/reports/bookings")
      .set("Authorization", `Bearer ${ctx.adminToken}`)
      .expect(200);
  });

  it("rejects invalid report query parameters with 400 (from > to, naive timestamps, unknown params)", async () => {
    if (!ctx) throw new Error("App not initialized");
    const server = ctx.app.getHttpServer();

    const invertedRange = await request(server)
      .get("/api/v1/reports/bookings")
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .query({
        from: "2027-02-01T00:00:00.000Z",
        to: "2027-01-31T23:59:59.999Z",
      })
      .expect(400);
    expect(invertedRange.body.code).toBe("INVALID_TIME_RANGE");

    await request(server)
      .get("/api/v1/reports/bookings")
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .query({ from: "2027-01-01T00:00:00" })
      .expect(400);

    await request(server)
      .get("/api/v1/reports/bookings")
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .query({ status: BookingStatus.PENDING })
      .expect(400);
  });

  it("aggregates booking metrics by status and ascending UTC month with optional from/to filtering", async () => {
    if (!ctx) throw new Error("App not initialized");
    const server = ctx.app.getHttpServer();

    await ctx.prismaDouble.booking.create({
      data: {
        customerId: CUSTOMER_1_ID,
        scheduleId: SLOT_SHARED_FAR_ID,
        quantity: 1,
        isExclusive: false,
        reservedSeats: 1,
        status: BookingStatus.PENDING,
        unitPrice: 150_000,
        totalPrice: 150_000n,
        cancellationFee: 0n,
        bookedAt: new Date("2026-12-31T23:30:00.000Z"),
      },
    });
    await ctx.prismaDouble.booking.create({
      data: {
        customerId: CUSTOMER_1_ID,
        scheduleId: SLOT_SHARED_FAR_ID,
        processedById: STAFF_ID,
        quantity: 2,
        isExclusive: false,
        reservedSeats: 2,
        status: BookingStatus.CONFIRMED,
        unitPrice: 150_000,
        totalPrice: 300_000n,
        cancellationFee: 0n,
        bookedAt: new Date("2027-01-05T10:00:00.000Z"),
      },
    });
    await ctx.prismaDouble.booking.create({
      data: {
        customerId: CUSTOMER_2_ID,
        scheduleId: SLOT_SHARED_NEAR_ID,
        processedById: STAFF_ID,
        cancelledById: CUSTOMER_2_ID,
        quantity: 1,
        isExclusive: false,
        reservedSeats: 1,
        status: BookingStatus.CANCELLED,
        unitPrice: 150_001,
        totalPrice: 150_001n,
        cancellationFee: 75_001n,
        bookedAt: new Date("2027-01-20T12:00:00.000Z"),
        cancelledAt: new Date("2027-01-21T12:00:00.000Z"),
      },
    });
    await ctx.prismaDouble.booking.create({
      data: {
        customerId: CUSTOMER_2_ID,
        scheduleId: SLOT_BOTH_BUYOUT_ID,
        processedById: ADMIN_ID,
        quantity: 4,
        isExclusive: true,
        reservedSeats: 4,
        status: BookingStatus.COMPLETED,
        unitPrice: 250_000,
        totalPrice: 1_000_000n,
        cancellationFee: 0n,
        bookedAt: new Date("2027-02-01T00:00:00.000Z"),
      },
    });
    await ctx.prismaDouble.booking.create({
      data: {
        customerId: CUSTOMER_1_ID,
        scheduleId: SLOT_EXCLUSIVE_ID,
        processedById: STAFF_ID,
        quantity: 1,
        isExclusive: true,
        reservedSeats: 4,
        status: BookingStatus.REJECTED,
        unitPrice: 420_000,
        totalPrice: 420_000n,
        cancellationFee: 0n,
        bookedAt: new Date("2027-02-15T08:00:00.000Z"),
      },
    });

    const fullReport = await request(server)
      .get("/api/v1/reports/bookings")
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .expect(200);

    expect(fullReport.body).toEqual({
      totalBookings: 5,
      grossAmount: 2_020_001,
      cancellationFees: 75_001,
      realizedRevenue: 1_375_001,
      byStatus: [
        {
          status: BookingStatus.PENDING,
          count: 1,
          grossAmount: 150_000,
          cancellationFees: 0,
          realizedRevenue: 0,
        },
        {
          status: BookingStatus.CONFIRMED,
          count: 1,
          grossAmount: 300_000,
          cancellationFees: 0,
          realizedRevenue: 300_000,
        },
        {
          status: BookingStatus.REJECTED,
          count: 1,
          grossAmount: 420_000,
          cancellationFees: 0,
          realizedRevenue: 0,
        },
        {
          status: BookingStatus.CANCELLED,
          count: 1,
          grossAmount: 150_001,
          cancellationFees: 75_001,
          realizedRevenue: 75_001,
        },
        {
          status: BookingStatus.COMPLETED,
          count: 1,
          grossAmount: 1_000_000,
          cancellationFees: 0,
          realizedRevenue: 1_000_000,
        },
      ],
      byMonth: [
        {
          month: "2026-12",
          totalBookings: 1,
          pendingCount: 1,
          confirmedCount: 0,
          rejectedCount: 0,
          cancelledCount: 0,
          completedCount: 0,
          grossAmount: 150_000,
          cancellationFees: 0,
          realizedRevenue: 0,
        },
        {
          month: "2027-01",
          totalBookings: 2,
          pendingCount: 0,
          confirmedCount: 1,
          rejectedCount: 0,
          cancelledCount: 1,
          completedCount: 0,
          grossAmount: 450_001,
          cancellationFees: 75_001,
          realizedRevenue: 375_001,
        },
        {
          month: "2027-02",
          totalBookings: 2,
          pendingCount: 0,
          confirmedCount: 0,
          rejectedCount: 1,
          cancelledCount: 0,
          completedCount: 1,
          grossAmount: 1_420_000,
          cancellationFees: 0,
          realizedRevenue: 1_000_000,
        },
      ],
    });

    const janReport = await request(server)
      .get("/api/v1/reports/bookings")
      .set("Authorization", `Bearer ${ctx.adminToken}`)
      .query({
        from: "2027-01-01T00:00:00.000Z",
        to: "2027-01-31T23:59:59.999Z",
      })
      .expect(200);
    expect(janReport.body.totalBookings).toBe(2);
    expect(janReport.body.realizedRevenue).toBe(375_001);
    expect(janReport.body.byMonth).toHaveLength(1);
    expect(janReport.body.byMonth[0].month).toBe("2027-01");

    const emptyReport = await request(server)
      .get("/api/v1/reports/bookings")
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .query({
        from: "2030-01-01T00:00:00.000Z",
        to: "2030-01-31T23:59:59.999Z",
      })
      .expect(200);
    expect(emptyReport.body.totalBookings).toBe(0);
    expect(emptyReport.body.byStatus).toHaveLength(5);
    expect(emptyReport.body.byMonth).toEqual([]);
  });
});
