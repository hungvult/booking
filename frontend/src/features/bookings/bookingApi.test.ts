import { AxiosHeaders } from "axios";
import type {
  AxiosAdapter,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from "axios";
import { afterEach, describe, expect, it } from "vitest";
import { apiClient } from "../../api/client";
import type { PaginatedResponse } from "../catalog/catalogTypes";
import {
  cancelManagedBooking,
  cancelMyBooking,
  completeBooking,
  confirmBooking,
  createBatchBooking,
  createBooking,
  getBookingsReport,
  getManageBookingById,
  getMyBookingById,
  listManageBookings,
  listMyBookings,
  rejectBooking,
  toUtcDayEndIso,
  toUtcDayStartIso,
} from "./bookingApi";
import type {
  BatchBookingResponse,
  BookingSummary,
  BookingsReportResponse,
  ManageListBookingsQuery,
} from "./bookingTypes";

function makeResponse<T>(
  config: InternalAxiosRequestConfig,
  status: number,
  data: T,
): AxiosResponse<T> {
  return {
    data,
    status,
    statusText: String(status),
    headers: new AxiosHeaders(),
    config,
  };
}

function parseBody(data: unknown): Record<string, unknown> {
  if (typeof data === "string") {
    return JSON.parse(data) as Record<string, unknown>;
  }
  return (data ?? {}) as Record<string, unknown>;
}

function makeBookingSummary(
  overrides: Partial<BookingSummary> = {},
): BookingSummary {
  return {
    id: "bkg-1",
    customerId: "cust-1",
    scheduleId: "sch-1",
    processedById: null,
    cancelledById: null,
    quantity: 2,
    isExclusive: false,
    reservedSeats: 2,
    status: "PENDING",
    unitPrice: 150000,
    totalPrice: 300000,
    cancellationFee: 0,
    bookedAt: "2027-01-10T08:00:00.000Z",
    cancelledAt: null,
    createdAt: "2027-01-10T08:00:00.000Z",
    updatedAt: "2027-01-10T08:00:00.000Z",
    customer: {
      id: "cust-1",
      email: "customer@booking.local",
      fullName: "Nguyen Van A",
    },
    schedule: {
      id: "sch-1",
      serviceUnitId: "unit-1",
      serviceId: "svc-1",
      startTime: "2027-01-12T09:00:00.000Z",
      endTime: "2027-01-12T10:00:00.000Z",
      capacity: 10,
      bookedCount: 2,
      isActive: true,
      serviceUnit: {
        id: "unit-1",
        name: "Default",
        isActive: true,
      },
      service: {
        id: "svc-1",
        name: "Morning Strength",
        durationMinutes: 60,
        price: 150000,
        bookingMode: "SHARED_ONLY",
        isActive: true,
        provider: {
          id: "prov-1",
          name: "Central Fitness",
          isActive: true,
        },
        category: {
          id: "cat-1",
          name: "Fitness",
          slug: "fitness",
          isActive: true,
        },
      },
    },
    ...overrides,
  };
}

describe("bookingApi", () => {
  const originalAdapter = apiClient.defaults.adapter;

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
  });

  describe("UTC day-boundary helpers", () => {
    it("formats valid YYYY-MM-DD dates into UTC start and end ISO timestamps", () => {
      expect(toUtcDayStartIso("2027-01-10")).toBe("2027-01-10T00:00:00.000Z");
      expect(toUtcDayEndIso("2027-01-10")).toBe("2027-01-10T23:59:59.999Z");
      expect(toUtcDayStartIso(" 2028-02-29 ")).toBe("2028-02-29T00:00:00.000Z");
    });

    it("rejects malformed or impossible calendar dates", () => {
      expect(() => toUtcDayStartIso("")).toThrow(RangeError);
      expect(() => toUtcDayStartIso("2027-02-30")).toThrow(RangeError);
      expect(() => toUtcDayEndIso("2027/01/10")).toThrow(RangeError);
      expect(() => toUtcDayEndIso("2027-13-01")).toThrow(RangeError);
    });
  });

  describe("customer booking endpoints", () => {
    it("posts POST /bookings with scheduleId, integer quantity, and isExclusive", async () => {
      const captured: { method?: string; url?: string; body?: unknown } = {};
      const expected = makeBookingSummary({
        isExclusive: true,
        reservedSeats: 10,
      });

      const adapter: AxiosAdapter = async (config) => {
        captured.method = config.method;
        captured.url = config.url;
        captured.body = parseBody(config.data);
        return makeResponse(config, 201, expected);
      };
      apiClient.defaults.adapter = adapter;

      const result = await createBooking({
        scheduleId: "sch-1",
        quantity: 2,
        isExclusive: true,
      });

      expect(result).toEqual(expected);
      expect(captured).toEqual({
        method: "post",
        url: "/bookings",
        body: {
          scheduleId: "sch-1",
          quantity: 2,
          isExclusive: true,
        },
      });
    });

    it("posts POST /bookings/batch with normalized items", async () => {
      const captured: { method?: string; url?: string; body?: unknown } = {};
      const expected: BatchBookingResponse = {
        bookings: [makeBookingSummary()],
        totalAmount: 300000,
      };

      apiClient.defaults.adapter = async (config) => {
        captured.method = config.method;
        captured.url = config.url;
        captured.body = parseBody(config.data);
        return makeResponse(config, 201, expected);
      };

      const result = await createBatchBooking({
        items: [
          { scheduleId: "sch-1", quantity: 2.9, isExclusive: false },
          { scheduleId: "sch-2", quantity: 1 },
        ],
      });

      expect(result).toEqual(expected);
      expect(captured).toEqual({
        method: "post",
        url: "/bookings/batch",
        body: {
          items: [
            { scheduleId: "sch-1", quantity: 2, isExclusive: false },
            { scheduleId: "sch-2", quantity: 1 },
          ],
        },
      });
    });

    it("requests GET /bookings/me with cleaned params, explicit ISO dates, and limit clamped 1..50", async () => {
      const captured: { url?: string; params?: unknown } = {};
      const payload: PaginatedResponse<BookingSummary> = {
        data: [makeBookingSummary()],
        meta: { total: 1, page: 1, limit: 50, totalPages: 1 },
      };

      apiClient.defaults.adapter = async (config) => {
        captured.url = config.url;
        captured.params = config.params;
        return makeResponse(config, 200, payload);
      };

      const result = await listMyBookings({
        status: "PENDING",
        from: toUtcDayStartIso("2027-01-01"),
        to: "2027-01-10T12:00:00+07:00",
        page: 0,
        limit: 200,
      });

      expect(result).toEqual(payload);
      expect(captured).toEqual({
        url: "/bookings/me",
        params: {
          status: "PENDING",
          from: "2027-01-01T00:00:00.000Z",
          to: "2027-01-10T12:00:00+07:00",
          page: 1,
          limit: 50,
        },
      });
    });

    it("encodes id for GET /bookings/me/:id and PATCH /bookings/me/:id/cancel", async () => {
      const calls: Array<{ method?: string; url?: string }> = [];
      const booking = makeBookingSummary({ status: "CANCELLED" });

      apiClient.defaults.adapter = async (config) => {
        calls.push({ method: config.method, url: config.url });
        return makeResponse(config, 200, booking);
      };

      await getMyBookingById("id/with?chars");
      await cancelMyBooking("id/with?chars");

      expect(calls).toEqual([
        { method: "get", url: "/bookings/me/id%2Fwith%3Fchars" },
        { method: "patch", url: "/bookings/me/id%2Fwith%3Fchars/cancel" },
      ]);
    });
  });

  describe("staff booking queue and report endpoints", () => {
    it("requests GET /bookings with ManageListBookingsQueryDto fields and strips unsupported search", async () => {
      const captured: { url?: string; params?: Record<string, unknown> } = {};
      const payload: PaginatedResponse<BookingSummary> = {
        data: [],
        meta: { total: 0, page: 1, limit: 10, totalPages: 0 },
      };

      apiClient.defaults.adapter = async (config) => {
        captured.url = config.url;
        captured.params = config.params as Record<string, unknown>;
        return makeResponse(config, 200, payload);
      };

      const unsafeQuery = {
        status: "CONFIRMED",
        from: toUtcDayStartIso("2027-01-01"),
        to: toUtcDayEndIso("2027-01-31"),
        customerId: "cust-1",
        serviceId: "svc-1",
        serviceUnitId: "unit-1",
        providerId: "prov-1",
        scheduleId: "   ",
        search: "should-never-be-sent",
        page: 2,
        limit: 20,
      } as ManageListBookingsQuery & { search: string };

      await listManageBookings(unsafeQuery);

      expect(captured.url).toBe("/bookings");
      expect(captured.params).toEqual({
        status: "CONFIRMED",
        from: "2027-01-01T00:00:00.000Z",
        to: "2027-01-31T23:59:59.999Z",
        customerId: "cust-1",
        serviceId: "svc-1",
        serviceUnitId: "unit-1",
        providerId: "prov-1",
        page: 2,
        limit: 20,
      });
      expect(captured.params).not.toHaveProperty("search");
      expect(captured.params).not.toHaveProperty("scheduleId");
    });

    it("calls staff detail and lifecycle transition endpoints with encoded IDs", async () => {
      const calls: Array<{ method?: string; url?: string }> = [];
      const booking = makeBookingSummary();

      apiClient.defaults.adapter = async (config) => {
        calls.push({ method: config.method, url: config.url });
        return makeResponse(config, 200, booking);
      };

      await getManageBookingById("b/1");
      await confirmBooking("b/1");
      await rejectBooking("b/1");
      await completeBooking("b/1");
      await cancelManagedBooking("b/1");

      expect(calls).toEqual([
        { method: "get", url: "/bookings/b%2F1" },
        { method: "patch", url: "/bookings/b%2F1/confirm" },
        { method: "patch", url: "/bookings/b%2F1/reject" },
        { method: "patch", url: "/bookings/b%2F1/complete" },
        { method: "patch", url: "/bookings/b%2F1/cancel" },
      ]);
    });

    it("requests GET /reports/bookings with only from and to parameters", async () => {
      const captured: { url?: string; params?: Record<string, unknown> } = {};
      const report: BookingsReportResponse = {
        totalBookings: 2,
        grossAmount: 300000,
        cancellationFees: 0,
        realizedRevenue: 300000,
        byStatus: [],
        byMonth: [],
      };

      apiClient.defaults.adapter = async (config) => {
        captured.url = config.url;
        captured.params = config.params as Record<string, unknown>;
        return makeResponse(config, 200, report);
      };

      const unsafeReportQuery = {
        from: toUtcDayStartIso("2027-01-01"),
        to: toUtcDayEndIso("2027-01-31"),
        page: 1,
        limit: 10,
        status: "CONFIRMED",
      } as {
        from: string;
        to: string;
        page: number;
        limit: number;
        status: string;
      };

      const result = await getBookingsReport(unsafeReportQuery);

      expect(result).toEqual(report);
      expect(captured).toEqual({
        url: "/reports/bookings",
        params: {
          from: "2027-01-01T00:00:00.000Z",
          to: "2027-01-31T23:59:59.999Z",
        },
      });
    });
  });
});
