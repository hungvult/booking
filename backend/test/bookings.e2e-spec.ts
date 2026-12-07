import { BookingStatus } from "@prisma/client";
import request from "supertest";
import {
  ADMIN_ID,
  BookingsReportsE2eContext,
  CUSTOMER_1_ID,
  CUSTOMER_2_ID,
  initBookingsReportsE2eApp,
  PROV_ALT_ID,
  SLOT_BOTH_BUYOUT_ID,
  SLOT_BOTH_SHARED_ID,
  SLOT_EDIT_GUARD_ID,
  SLOT_EXCLUSIVE_ID,
  SLOT_INACTIVE_CAT_ID,
  SLOT_INACTIVE_ID,
  SLOT_INACTIVE_PROV_ID,
  SLOT_INACTIVE_SVC_ID,
  SLOT_INACTIVE_UNIT_ID,
  SLOT_PAST_ID,
  SLOT_SHARED_FAR_ID,
  SLOT_SHARED_NEAR_ID,
  STAFF_ID,
  SVC_BOTH_ID,
  SVC_SHARED_ID,
  UNIT_INACTIVE_ID,
} from "./helpers/bookings-reports.double";

describe("Bookings HTTP/RBAC/Lifecycle (e2e)", () => {
  let ctx: BookingsReportsE2eContext | undefined;

  beforeEach(async () => {
    ctx = await initBookingsReportsE2eApp();
  });

  afterEach(async () => {
    await ctx?.app.close();
    ctx = undefined;
  });

  it("enforces full RBAC matrix (401 unauthenticated, 403 wrong roles) across customer, staff, and admin routes", async () => {
    if (!ctx) throw new Error("App not initialized");
    const server = ctx.app.getHttpServer();
    const dummyId = "99999999-9999-4999-8999-999999999999";

    const customerOnlyRoutes: Array<{
      method: "get" | "post" | "patch";
      path: string;
      body?: Record<string, unknown>;
    }> = [
      {
        method: "post",
        path: "/api/v1/bookings",
        body: { scheduleId: SLOT_SHARED_FAR_ID, quantity: 1 },
      },
      {
        method: "post",
        path: "/api/v1/bookings/batch",
        body: { items: [{ scheduleId: SLOT_SHARED_FAR_ID, quantity: 1 }] },
      },
      { method: "get", path: "/api/v1/bookings/me" },
      { method: "get", path: `/api/v1/bookings/me/${dummyId}` },
      { method: "patch", path: `/api/v1/bookings/me/${dummyId}/cancel` },
    ];

    for (const spec of customerOnlyRoutes) {
      await request(server)[spec.method](spec.path).expect(401);
      await request(server)
        [spec.method](spec.path)
        .set("Authorization", `Bearer ${ctx.staffToken}`)
        .send(spec.body)
        .expect(403);
      await request(server)
        [spec.method](spec.path)
        .set("Authorization", `Bearer ${ctx.adminToken}`)
        .send(spec.body)
        .expect(403);
    }

    const staffAdminRoutes: Array<{
      method: "get" | "patch";
      path: string;
      allowedStatus: number;
    }> = [
      { method: "get", path: "/api/v1/bookings", allowedStatus: 200 },
      {
        method: "get",
        path: `/api/v1/bookings/${dummyId}`,
        allowedStatus: 404,
      },
      {
        method: "patch",
        path: `/api/v1/bookings/${dummyId}/confirm`,
        allowedStatus: 404,
      },
      {
        method: "patch",
        path: `/api/v1/bookings/${dummyId}/reject`,
        allowedStatus: 404,
      },
      {
        method: "patch",
        path: `/api/v1/bookings/${dummyId}/complete`,
        allowedStatus: 404,
      },
      {
        method: "patch",
        path: `/api/v1/bookings/${dummyId}/cancel`,
        allowedStatus: 404,
      },
    ];

    for (const spec of staffAdminRoutes) {
      await request(server)[spec.method](spec.path).expect(401);
      await request(server)
        [spec.method](spec.path)
        .set("Authorization", `Bearer ${ctx.customer1Token}`)
        .expect(403);
      await request(server)
        [spec.method](spec.path)
        .set("Authorization", `Bearer ${ctx.staffToken}`)
        .expect(spec.allowedStatus);
      await request(server)
        [spec.method](spec.path)
        .set("Authorization", `Bearer ${ctx.adminToken}`)
        .expect(spec.allowedStatus);
    }
  });

  it("validates DTO rejections, ParseUUIDPipe 400s, forbidNonWhitelisted fields, and inactive/past targets", async () => {
    if (!ctx) throw new Error("App not initialized");
    const server = ctx.app.getHttpServer();

    // forbidNonWhitelisted on /bookings/me query and POST /bookings body
    await request(server)
      .get("/api/v1/bookings/me")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .query({ customerId: CUSTOMER_1_ID })
      .expect(400);

    await request(server)
      .get("/api/v1/bookings/me")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .query({ serviceUnitId: UNIT_INACTIVE_ID })
      .expect(400);

    await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({ scheduleId: SLOT_SHARED_FAR_ID, quantity: 1, extraField: true })
      .expect(400);

    await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({ scheduleId: SLOT_SHARED_FAR_ID, quantity: 0 })
      .expect(400);

    await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({ scheduleId: "not-a-uuid", quantity: 1 })
      .expect(400);

    // ParseUUIDPipe 400 across booking ID route params
    for (const [method, path, token] of [
      ["get", "/api/v1/bookings/me/not-a-uuid", ctx.customer1Token],
      ["patch", "/api/v1/bookings/me/not-a-uuid/cancel", ctx.customer1Token],
      ["get", "/api/v1/bookings/not-a-uuid", ctx.staffToken],
      ["patch", "/api/v1/bookings/not-a-uuid/confirm", ctx.staffToken],
      ["patch", "/api/v1/bookings/not-a-uuid/reject", ctx.staffToken],
      ["patch", "/api/v1/bookings/not-a-uuid/complete", ctx.staffToken],
      ["patch", "/api/v1/bookings/not-a-uuid/cancel", ctx.staffToken],
    ] as const) {
      await request(server)
        [method](path)
        .set("Authorization", `Bearer ${token}`)
        .expect(400);
    }

    // Naive timestamp and inverted from > to -> 400
    await request(server)
      .get("/api/v1/bookings/me")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .query({ from: "2027-01-01T00:00:00" })
      .expect(400);

    await request(server)
      .get("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .query({
        from: "2027-02-01T00:00:00.000Z",
        to: "2027-01-01T00:00:00.000Z",
      })
      .expect(400);

    // Missing schedule -> 404
    const missingRes = await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({
        scheduleId: "99999999-9999-4999-8999-999999999999",
        quantity: 1,
      })
      .expect(404);
    expect(missingRes.body.code).toBe("SCHEDULE_NOT_FOUND");

    // Inactive schedule/serviceUnit/service/provider/category and past schedule -> 400
    for (const [slotId, expectedCode] of [
      [SLOT_INACTIVE_ID, "INACTIVE_SCHEDULE"],
      [SLOT_INACTIVE_UNIT_ID, "INACTIVE_SERVICE_UNIT"],
      [SLOT_INACTIVE_SVC_ID, "INACTIVE_SERVICE"],
      [SLOT_INACTIVE_PROV_ID, "INACTIVE_PROVIDER"],
      [SLOT_INACTIVE_CAT_ID, "INACTIVE_CATEGORY"],
      [SLOT_PAST_ID, "PAST_SCHEDULE"],
    ] as const) {
      const res = await request(server)
        .post("/api/v1/bookings")
        .set("Authorization", `Bearer ${ctx.customer1Token}`)
        .send({ scheduleId: slotId, quantity: 1 })
        .expect(400);
      expect(res.body.code).toBe(expectedCode);
    }
  });

  it("allocates seats and computes pricing across SHARED_ONLY, EXCLUSIVE_ONLY, and BOTH modes", async () => {
    if (!ctx) throw new Error("App not initialized");
    const server = ctx.app.getHttpServer();

    // SHARED_ONLY
    const exclOnShared = await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({
        scheduleId: SLOT_SHARED_FAR_ID,
        quantity: 1,
        isExclusive: true,
      })
      .expect(400);
    expect(exclOnShared.body.code).toBe("EXCLUSIVE_NOT_ALLOWED");

    const sharedOverCap = await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({ scheduleId: SLOT_SHARED_FAR_ID, quantity: 6 })
      .expect(409);
    expect(sharedOverCap.body.code).toBe("INSUFFICIENT_CAPACITY");

    const sharedCreated = await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({ scheduleId: SLOT_SHARED_FAR_ID, quantity: 2 })
      .expect(201);
    expect(sharedCreated.body).toMatchObject({
      isExclusive: false,
      reservedSeats: 2,
      unitPrice: 150_000,
      totalPrice: 300_000,
      status: BookingStatus.PENDING,
      schedule: { bookedCount: 2 },
    });

    // EXCLUSIVE_ONLY (flat unitPrice pricing)
    const sharedOnExcl = await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({
        scheduleId: SLOT_EXCLUSIVE_ID,
        quantity: 1,
        isExclusive: false,
      })
      .expect(400);
    expect(sharedOnExcl.body.code).toBe("SHARED_NOT_ALLOWED");

    const exclCreated = await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({ scheduleId: SLOT_EXCLUSIVE_ID, quantity: 2 })
      .expect(201);
    expect(exclCreated.body).toMatchObject({
      isExclusive: true,
      quantity: 2,
      reservedSeats: 4,
      unitPrice: 420_000,
      totalPrice: 420_000,
      status: BookingStatus.PENDING,
      schedule: { bookedCount: 4 },
    });

    const secondExcl = await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer2Token}`)
      .send({ scheduleId: SLOT_EXCLUSIVE_ID, quantity: 1 })
      .expect(409);
    expect(secondExcl.body.code).toBe("SLOT_NOT_EMPTY");

    // BOTH (shared vs buyout unitPrice * capacity)
    const bothShared = await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({ scheduleId: SLOT_BOTH_SHARED_ID, quantity: 1 })
      .expect(201);
    expect(bothShared.body).toMatchObject({
      isExclusive: false,
      reservedSeats: 1,
      unitPrice: 250_000,
      totalPrice: 250_000,
      schedule: { bookedCount: 1 },
    });

    const buyoutAfterShared = await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer2Token}`)
      .send({
        scheduleId: SLOT_BOTH_SHARED_ID,
        quantity: 1,
        isExclusive: true,
      })
      .expect(409);
    expect(buyoutAfterShared.body.code).toBe("SLOT_NOT_EMPTY");

    const bothBuyout = await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer2Token}`)
      .send({
        scheduleId: SLOT_BOTH_BUYOUT_ID,
        quantity: 2,
        isExclusive: true,
      })
      .expect(201);
    expect(bothBuyout.body).toMatchObject({
      isExclusive: true,
      quantity: 2,
      reservedSeats: 4,
      unitPrice: 250_000,
      totalPrice: 1_000_000,
      schedule: { bookedCount: 4 },
    });
  });

  it("enforces customer ownership isolation and cancellation fee rules (0%, 50% rounded, past 400)", async () => {
    if (!ctx) throw new Error("App not initialized");
    const server = ctx.app.getHttpServer();

    const pendingNear = await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({ scheduleId: SLOT_SHARED_NEAR_ID, quantity: 2 })
      .expect(201);

    // Owner reads own booking (200); non-owner gets 404 on read & cancel
    const ownDetail = await request(server)
      .get(`/api/v1/bookings/me/${pendingNear.body.id}`)
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .expect(200);
    expect(ownDetail.body.id).toBe(pendingNear.body.id);

    await request(server)
      .get(`/api/v1/bookings/me/${pendingNear.body.id}`)
      .set("Authorization", `Bearer ${ctx.customer2Token}`)
      .expect(404);
    await request(server)
      .patch(`/api/v1/bookings/me/${pendingNear.body.id}/cancel`)
      .set("Authorization", `Bearer ${ctx.customer2Token}`)
      .expect(404);

    // Cancel PENDING (< 24h) -> 0% fee
    const cancelledPending = await request(server)
      .patch(`/api/v1/bookings/me/${pendingNear.body.id}/cancel`)
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .expect(200);
    expect(cancelledPending.body).toMatchObject({
      status: BookingStatus.CANCELLED,
      cancellationFee: 0,
      processedById: null,
      cancelledById: CUSTOMER_1_ID,
      schedule: { bookedCount: 0 },
    });
    expect(cancelledPending.body.cancelledAt).toEqual(expect.any(String));

    await request(server)
      .patch(`/api/v1/bookings/me/${pendingNear.body.id}/cancel`)
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .expect(409);

    // Cancel CONFIRMED < 24h (odd unitPrice 150_001 -> 75_001 fee)
    const confirmedNear = await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({ scheduleId: SLOT_SHARED_NEAR_ID, quantity: 1 })
      .expect(201);
    await request(server)
      .patch(`/api/v1/bookings/${confirmedNear.body.id}/confirm`)
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .expect(200);

    const cancelledConfirmedNear = await request(server)
      .patch(`/api/v1/bookings/me/${confirmedNear.body.id}/cancel`)
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .expect(200);
    expect(cancelledConfirmedNear.body).toMatchObject({
      status: BookingStatus.CANCELLED,
      totalPrice: 150_001,
      cancellationFee: 75_001,
      processedById: STAFF_ID,
      cancelledById: CUSTOMER_1_ID,
      schedule: { bookedCount: 0 },
    });

    // Cancel CONFIRMED >= 24h -> 0% fee preserving processedById
    const confirmedFar = await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({ scheduleId: SLOT_SHARED_FAR_ID, quantity: 2 })
      .expect(201);
    await request(server)
      .patch(`/api/v1/bookings/${confirmedFar.body.id}/confirm`)
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .expect(200);

    const cancelledConfirmedFar = await request(server)
      .patch(`/api/v1/bookings/me/${confirmedFar.body.id}/cancel`)
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .expect(200);
    expect(cancelledConfirmedFar.body).toMatchObject({
      status: BookingStatus.CANCELLED,
      cancellationFee: 0,
      processedById: STAFF_ID,
      cancelledById: CUSTOMER_1_ID,
      schedule: { bookedCount: 0 },
    });

    // Past startTime blocks customer cancellation (400 PAST_SCHEDULE_CANCELLATION)
    const soonPast = await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer2Token}`)
      .send({ scheduleId: SLOT_SHARED_FAR_ID, quantity: 1 })
      .expect(201);
    ctx.prismaDouble.schedules.find(
      (s) => s.id === SLOT_SHARED_FAR_ID,
    )!.startTime = new Date(Date.now() - 60_000);

    const pastCancel = await request(server)
      .patch(`/api/v1/bookings/me/${soonPast.body.id}/cancel`)
      .set("Authorization", `Bearer ${ctx.customer2Token}`)
      .expect(400);
    expect(pastCancel.body.code).toBe("PAST_SCHEDULE_CANCELLATION");
  });

  it("processes staff/admin lifecycle transitions (confirm, reject, complete, cancel) and terminal 409 guards", async () => {
    if (!ctx) throw new Error("App not initialized");
    const server = ctx.app.getHttpServer();

    // Staff/Admin can confirm and complete even on inactive & past schedule
    const booking1 = await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer2Token}`)
      .send({ scheduleId: SLOT_SHARED_FAR_ID, quantity: 1 })
      .expect(201);

    ctx.prismaDouble.schedules.find(
      (s) => s.id === SLOT_SHARED_FAR_ID,
    )!.startTime = new Date(Date.now() - 60_000);
    await request(server)
      .patch(`/api/v1/schedules/${SLOT_SHARED_FAR_ID}/status`)
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .send({ isActive: false })
      .expect(200);

    const confirmed = await request(server)
      .patch(`/api/v1/bookings/${booking1.body.id}/confirm`)
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .expect(200);
    expect(confirmed.body).toMatchObject({
      status: BookingStatus.CONFIRMED,
      processedById: STAFF_ID,
    });

    const completed = await request(server)
      .patch(`/api/v1/bookings/${booking1.body.id}/complete`)
      .set("Authorization", `Bearer ${ctx.adminToken}`)
      .expect(200);
    expect(completed.body).toMatchObject({
      status: BookingStatus.COMPLETED,
      processedById: ADMIN_ID,
      schedule: { bookedCount: 1 },
    });

    // Terminal COMPLETED blocks further staff transitions
    for (const action of ["confirm", "reject", "complete", "cancel"]) {
      await request(server)
        .patch(`/api/v1/bookings/${booking1.body.id}/${action}`)
        .set("Authorization", `Bearer ${ctx.adminToken}`)
        .expect(409);
    }

    // Reject PENDING releases seats and sets processedById
    const toReject = await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer2Token}`)
      .send({ scheduleId: SLOT_EXCLUSIVE_ID, quantity: 1 })
      .expect(201);
    const rejected = await request(server)
      .patch(`/api/v1/bookings/${toReject.body.id}/reject`)
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .expect(200);
    expect(rejected.body).toMatchObject({
      status: BookingStatus.REJECTED,
      processedById: STAFF_ID,
      cancellationFee: 0,
      schedule: { bookedCount: 0 },
    });
    await request(server)
      .patch(`/api/v1/bookings/${toReject.body.id}/confirm`)
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .expect(409);

    // Staff cancel from PENDING preserves processedById = null
    const toCancelPending = await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({ scheduleId: SLOT_BOTH_SHARED_ID, quantity: 1 })
      .expect(201);
    const staffCancelledPending = await request(server)
      .patch(`/api/v1/bookings/${toCancelPending.body.id}/cancel`)
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .expect(200);
    expect(staffCancelledPending.body).toMatchObject({
      status: BookingStatus.CANCELLED,
      cancellationFee: 0,
      processedById: null,
      cancelledById: STAFF_ID,
      schedule: { bookedCount: 0 },
    });

    // Staff/Admin cancel from CONFIRMED preserves prior processedById
    const toCancelConfirmed = await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({ scheduleId: SLOT_BOTH_BUYOUT_ID, quantity: 1 })
      .expect(201);
    await request(server)
      .patch(`/api/v1/bookings/${toCancelConfirmed.body.id}/confirm`)
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .expect(200);
    const adminCancelledConfirmed = await request(server)
      .patch(`/api/v1/bookings/${toCancelConfirmed.body.id}/cancel`)
      .set("Authorization", `Bearer ${ctx.adminToken}`)
      .expect(200);
    expect(adminCancelledConfirmed.body).toMatchObject({
      status: BookingStatus.CANCELLED,
      cancellationFee: 0,
      processedById: STAFF_ID,
      cancelledById: ADMIN_ID,
      schedule: { bookedCount: 0 },
    });
  });

  it("filters customer and staff booking listings by customerId, serviceId, providerId, scheduleId, status, from/to, and meta", async () => {
    if (!ctx) throw new Error("App not initialized");
    const server = ctx.app.getHttpServer();

    const b1 = await ctx.prismaDouble.booking.create({
      data: {
        customerId: CUSTOMER_1_ID,
        scheduleId: SLOT_SHARED_FAR_ID,
        quantity: 1,
        isExclusive: false,
        reservedSeats: 1,
        status: BookingStatus.PENDING,
        unitPrice: 150_000,
        totalPrice: 150_000n,
        bookedAt: new Date("2027-01-05T10:00:00.000Z"),
      },
    });
    const b2 = await ctx.prismaDouble.booking.create({
      data: {
        customerId: CUSTOMER_1_ID,
        scheduleId: SLOT_BOTH_SHARED_ID,
        processedById: STAFF_ID,
        quantity: 2,
        isExclusive: false,
        reservedSeats: 2,
        status: BookingStatus.CONFIRMED,
        unitPrice: 250_000,
        totalPrice: 500_000n,
        bookedAt: new Date("2027-01-15T10:00:00.000Z"),
      },
    });
    const b3 = await ctx.prismaDouble.booking.create({
      data: {
        customerId: CUSTOMER_2_ID,
        scheduleId: SLOT_EXCLUSIVE_ID,
        processedById: STAFF_ID,
        quantity: 1,
        isExclusive: true,
        reservedSeats: 4,
        status: BookingStatus.REJECTED,
        unitPrice: 420_000,
        totalPrice: 420_000n,
        bookedAt: new Date("2027-01-25T10:00:00.000Z"),
      },
    });

    // Customer 1 listing scoped to customer1 + from/to + pagination meta
    const myFiltered = await request(server)
      .get("/api/v1/bookings/me")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .query({
        from: "2027-01-10T00:00:00.000Z",
        to: "2027-01-20T00:00:00.000Z",
        page: 1,
        limit: 1,
      })
      .expect(200);
    expect(myFiltered.body.data).toHaveLength(1);
    expect(myFiltered.body.data[0].id).toBe(b2.id);
    expect(myFiltered.body.meta).toEqual({
      total: 1,
      page: 1,
      limit: 1,
      totalPages: 1,
    });

    // Staff filtering by customerId + serviceId + scheduleId + from/to
    const byServiceAndSchedule = await request(server)
      .get("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .query({
        customerId: CUSTOMER_1_ID,
        serviceId: SVC_SHARED_ID,
        scheduleId: SLOT_SHARED_FAR_ID,
        from: "2027-01-01T00:00:00.000Z",
        to: "2027-01-10T00:00:00.000Z",
      })
      .expect(200);
    expect(byServiceAndSchedule.body.data).toHaveLength(1);
    expect(byServiceAndSchedule.body.data[0].id).toBe(b1.id);

    // Staff filtering by providerId + status + page/limit meta
    const byProvider = await request(server)
      .get("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .query({
        providerId: PROV_ALT_ID,
        status: BookingStatus.REJECTED,
        page: 1,
        limit: 5,
      })
      .expect(200);
    expect(byProvider.body.data).toHaveLength(1);
    expect(byProvider.body.data[0].id).toBe(b3.id);

    // Staff filtering by serviceUnitId
    const sharedUnitId = ctx.prismaDouble.schedules.find(
      (s) => s.id === SLOT_SHARED_FAR_ID,
    )!.serviceUnitId;
    const byServiceUnit = await request(server)
      .get("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .query({ serviceUnitId: sharedUnitId })
      .expect(200);
    expect(byServiceUnit.body.data).toHaveLength(1);
    expect(byServiceUnit.body.data[0].id).toBe(b1.id);
    expect(byServiceUnit.body.data[0].schedule.serviceUnitId).toBe(
      sharedUnitId,
    );
    expect(byServiceUnit.body.data[0].schedule.serviceUnit).toMatchObject({
      id: sharedUnitId,
      name: "Default",
      isActive: true,
    });

    // Staff pagination across all bookings (sorted bookedAt desc)
    const paginatedAll = await request(server)
      .get("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.adminToken}`)
      .query({ serviceId: SVC_BOTH_ID, page: 1, limit: 1 })
      .expect(200);
    expect(paginatedAll.body.data).toHaveLength(1);
    expect(paginatedAll.body.meta).toEqual({
      total: 1,
      page: 1,
      limit: 1,
      totalPages: 1,
    });

    await request(server)
      .get(`/api/v1/bookings/${b3.id}`)
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .expect(200);
  });

  it("enforces schedule edit 409 and 400 conflict guards (SCHEDULE_HAS_BOOKINGS, EXCLUSIVE_BOOKING_EXISTS, CAPACITY_BELOW_BOOKED)", async () => {
    if (!ctx) throw new Error("App not initialized");
    const server = ctx.app.getHttpServer();

    const exclBooking = await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({
        scheduleId: SLOT_EDIT_GUARD_ID,
        quantity: 1,
        isExclusive: true,
      })
      .expect(201);

    const timeConflict = await request(server)
      .patch(`/api/v1/schedules/${SLOT_EDIT_GUARD_ID}`)
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .send({
        startTime: new Date(Date.now() + 96 * 3_600_000).toISOString(),
        endTime: new Date(Date.now() + 97 * 3_600_000).toISOString(),
      })
      .expect(409);
    expect(timeConflict.body.code).toBe("SCHEDULE_HAS_BOOKINGS");

    // EXCLUSIVE_BOOKING_EXISTS (409) precedes CAPACITY_BELOW_BOOKED (400)
    const capConflict = await request(server)
      .patch(`/api/v1/schedules/${SLOT_EDIT_GUARD_ID}`)
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .send({ capacity: 2 })
      .expect(409);
    expect(capConflict.body.code).toBe("EXCLUSIVE_BOOKING_EXISTS");

    // After cancelling exclusive booking, capacity edit succeeds while time edit remains blocked
    await request(server)
      .patch(`/api/v1/bookings/${exclBooking.body.id}/cancel`)
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .expect(200);

    const capUpdated = await request(server)
      .patch(`/api/v1/schedules/${SLOT_EDIT_GUARD_ID}`)
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .send({ capacity: 6 })
      .expect(200);
    expect(capUpdated.body.capacity).toBe(6);

    const timeStillConflict = await request(server)
      .patch(`/api/v1/schedules/${SLOT_EDIT_GUARD_ID}`)
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .send({
        endTime: new Date(Date.now() + 74 * 3_600_000).toISOString(),
      })
      .expect(409);
    expect(timeStillConflict.body.code).toBe("SCHEDULE_HAS_BOOKINGS");

    // Shared booking holding 2 seats rejects capacity=1 with 400 CAPACITY_BELOW_BOOKED
    await request(server)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({ scheduleId: SLOT_SHARED_FAR_ID, quantity: 2 })
      .expect(201);
    const capBelowBooked = await request(server)
      .patch(`/api/v1/schedules/${SLOT_SHARED_FAR_ID}`)
      .set("Authorization", `Bearer ${ctx.staffToken}`)
      .send({ capacity: 1 })
      .expect(400);
    expect(capBelowBooked.body.code).toBe("CAPACITY_BELOW_BOOKED");
  });

  it("supports atomic POST /api/v1/bookings/batch happy path, validations, 404, INACTIVE_SERVICE_UNIT, and rollback", async () => {
    if (!ctx) throw new Error("App not initialized");
    const server = ctx.app.getHttpServer();

    // Empty and >20 items -> 400 DTO validation
    await request(server)
      .post("/api/v1/bookings/batch")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({ items: [] })
      .expect(400);

    await request(server)
      .post("/api/v1/bookings/batch")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({
        items: Array.from({ length: 21 }, () => ({
          scheduleId: SLOT_SHARED_FAR_ID,
          quantity: 1,
        })),
      })
      .expect(400);

    // Duplicate scheduleId (case-insensitive) -> 400 DUPLICATE_SCHEDULE_IN_BATCH
    const dupRes = await request(server)
      .post("/api/v1/bookings/batch")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({
        items: [
          { scheduleId: SLOT_SHARED_FAR_ID.toUpperCase(), quantity: 1 },
          { scheduleId: SLOT_SHARED_FAR_ID.toLowerCase(), quantity: 2 },
        ],
      })
      .expect(400);
    expect(dupRes.body.code).toBe("DUPLICATE_SCHEDULE_IN_BATCH");

    // 404 when one schedule in batch is missing -> zero mutation on first schedule
    const missingBatchRes = await request(server)
      .post("/api/v1/bookings/batch")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({
        items: [
          { scheduleId: SLOT_SHARED_FAR_ID, quantity: 2 },
          { scheduleId: "99999999-9999-4999-8999-999999999999", quantity: 1 },
        ],
      })
      .expect(404);
    expect(missingBatchRes.body.code).toBe("SCHEDULE_NOT_FOUND");
    expect(
      ctx.prismaDouble.schedules.find((s) => s.id === SLOT_SHARED_FAR_ID)!
        .bookedCount,
    ).toBe(0);

    // INACTIVE_SERVICE_UNIT on 2nd item -> 400 and item 1 rolled back
    const inactiveUnitBatch = await request(server)
      .post("/api/v1/bookings/batch")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({
        items: [
          { scheduleId: SLOT_SHARED_FAR_ID, quantity: 2 },
          { scheduleId: SLOT_INACTIVE_UNIT_ID, quantity: 1 },
        ],
      })
      .expect(400);
    expect(inactiveUnitBatch.body.code).toBe("INACTIVE_SERVICE_UNIT");
    expect(
      ctx.prismaDouble.schedules.find((s) => s.id === SLOT_SHARED_FAR_ID)!
        .bookedCount,
    ).toBe(0);
    expect(ctx.prismaDouble.bookings).toHaveLength(0);

    // Partial capacity overflow on 2nd item -> 409 and item 1 rolled back cleanly
    const overflowBatch = await request(server)
      .post("/api/v1/bookings/batch")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({
        items: [
          { scheduleId: SLOT_SHARED_FAR_ID, quantity: 2 },
          { scheduleId: SLOT_BOTH_SHARED_ID, quantity: 99 },
        ],
      })
      .expect(409);
    expect(overflowBatch.body.code).toBe("INSUFFICIENT_CAPACITY");
    expect(
      ctx.prismaDouble.schedules.find((s) => s.id === SLOT_SHARED_FAR_ID)!
        .bookedCount,
    ).toBe(0);
    expect(ctx.prismaDouble.bookings).toHaveLength(0);

    // Happy path with descending input order [SLOT_EXCLUSIVE_ID, SLOT_SHARED_FAR_ID]
    const happyBatch = await request(server)
      .post("/api/v1/bookings/batch")
      .set("Authorization", `Bearer ${ctx.customer1Token}`)
      .send({
        items: [
          { scheduleId: SLOT_EXCLUSIVE_ID, quantity: 1 },
          { scheduleId: SLOT_SHARED_FAR_ID, quantity: 2 },
        ],
      })
      .expect(201);

    expect(happyBatch.body.totalAmount).toBe(420_000 + 300_000);
    expect(happyBatch.body.bookings).toHaveLength(2);
    expect(happyBatch.body.bookings[0]).toMatchObject({
      scheduleId: SLOT_EXCLUSIVE_ID,
      isExclusive: true,
      reservedSeats: 4,
      totalPrice: 420_000,
      status: BookingStatus.PENDING,
      schedule: {
        serviceUnit: { name: "Default", isActive: true },
      },
    });
    expect(happyBatch.body.bookings[1]).toMatchObject({
      scheduleId: SLOT_SHARED_FAR_ID,
      isExclusive: false,
      reservedSeats: 2,
      totalPrice: 300_000,
      status: BookingStatus.PENDING,
      schedule: {
        serviceUnit: { name: "Default", isActive: true },
      },
    });
    expect(
      ctx.prismaDouble.schedules.find((s) => s.id === SLOT_EXCLUSIVE_ID)!
        .bookedCount,
    ).toBe(4);
    expect(
      ctx.prismaDouble.schedules.find((s) => s.id === SLOT_SHARED_FAR_ID)!
        .bookedCount,
    ).toBe(2);
  });
});
