import { AxiosHeaders } from "axios";
import type {
  AxiosAdapter,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from "axios";
import { afterEach, describe, expect, it } from "vitest";
import { apiClient } from "../../api/client";
import {
  cleanQueryParams,
  createCategory,
  createProvider,
  createSchedule,
  createService,
  createServiceUnit,
  getPublicServiceById,
  getServiceAvailability,
  listManageCategories,
  listManageProviders,
  listManageSchedules,
  listManageServices,
  listPublicCategories,
  listPublicProviders,
  listPublicSchedules,
  listPublicServices,
  toExplicitIsoString,
  updateCategory,
  updateCategoryStatus,
  updateProvider,
  updateProviderStatus,
  updateSchedule,
  updateScheduleStatus,
  updateService,
  updateServiceStatus,
  updateServiceUnit,
  updateServiceUnitStatus,
} from "./catalogApi";
import type {
  Category,
  PaginatedResponse,
  Provider,
  ScheduleSummary,
  ServiceAvailabilityResponse,
  ServiceDetail,
  ServiceSummary,
  ServiceUnit,
  UpdateCategoryPayload,
  UpdateSchedulePayload,
  UpdateServicePayload,
} from "./catalogTypes";

const EXPLICIT_ISO_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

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

describe("catalogApi", () => {
  const originalAdapter = apiClient.defaults.adapter;

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
  });

  describe("toExplicitIsoString and cleanQueryParams", () => {
    it("formats Dates, local datetime strings, and offset ISO strings for backend validation", () => {
      const fromDate = toExplicitIsoString(
        new Date("2027-01-10T09:00:00.000Z"),
      );
      expect(fromDate).toBe("2027-01-10T09:00:00.000Z");

      const withOffset = toExplicitIsoString("2027-01-10T09:00:00+07:00");
      expect(withOffset).toBe("2027-01-10T09:00:00+07:00");

      const fromLocalInput = toExplicitIsoString("2027-01-10T09:00");
      expect(fromLocalInput).toMatch(EXPLICIT_ISO_REGEX);

      expect(() => toExplicitIsoString("")).toThrow(RangeError);
      expect(() => toExplicitIsoString("not-a-date")).toThrow(RangeError);
      expect(() => toExplicitIsoString(new Date("invalid"))).toThrow(
        RangeError,
      );
    });

    it("sanitizes query params by omitting blanks, clamping limit 1..50, and keeping false and 0", () => {
      const cleaned = cleanQueryParams({
        search: "  pilates  ",
        categorySlug: "   ",
        providerId: undefined,
        categoryId: null,
        minPrice: 0,
        maxPrice: Number.NaN,
        isActive: false,
        page: 0,
        limit: 120,
      });

      expect(cleaned).toEqual({
        search: "pilates",
        minPrice: 0,
        isActive: false,
        page: 1,
        limit: 50,
      });

      expect(cleanQueryParams({ limit: -5 })).toEqual({ limit: 1 });
    });
  });

  describe("services endpoints", () => {
    it("lists public and manage services with search param and parses paginated response", async () => {
      const captured: InternalAxiosRequestConfig[] = [];
      const payload: PaginatedResponse<ServiceSummary> = {
        data: [
          {
            id: "svc-1",
            providerId: "prov-1",
            categoryId: "cat-1",
            name: "Morning Strength",
            description: "Small group strength session",
            durationMinutes: 60,
            price: 150000,
            capacity: 12,
            bookingMode: "SHARED_ONLY",
            isActive: true,
            provider: {
              id: "prov-1",
              name: "Central Fitness",
              address: "12 Nguyen Hue",
              phone: "02838210100",
              isActive: true,
            },
            category: {
              id: "cat-1",
              name: "Fitness",
              slug: "fitness",
              isActive: true,
            },
            serviceUnits: [
              {
                id: "unit-1",
                serviceId: "svc-1",
                name: "Default",
                isActive: true,
                createdAt: "2026-12-01T00:00:00.000Z",
                updatedAt: "2026-12-01T00:00:00.000Z",
              },
            ],
            createdAt: "2026-12-01T00:00:00.000Z",
            updatedAt: "2026-12-01T00:00:00.000Z",
          },
        ],
        meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
      };

      const adapter: AxiosAdapter = async (config) => {
        captured.push(config);
        return makeResponse(config, 200, payload);
      };
      apiClient.defaults.adapter = adapter;

      const publicResult = await listPublicServices({
        search: "  strength  ",
        categorySlug: "",
        bookingMode: "SHARED_ONLY",
        minPrice: 0,
        limit: 99,
      });

      expect(publicResult).toEqual(payload);
      expect(captured[0].method).toBe("get");
      expect(captured[0].url).toBe("/services");
      expect(captured[0].params).toEqual({
        search: "strength",
        bookingMode: "SHARED_ONLY",
        minPrice: 0,
        limit: 50,
      });

      await listManageServices({
        search: "morning",
        isActive: false,
        page: 2,
      });

      expect(captured[1].url).toBe("/services/manage");
      expect(captured[1].params).toEqual({
        search: "morning",
        isActive: false,
        page: 2,
      });
    });

    it("gets service detail and executes create, update (without providerId), and status mutations", async () => {
      const captured: InternalAxiosRequestConfig[] = [];
      const detail: ServiceDetail = {
        id: "svc-1",
        providerId: "prov-1",
        categoryId: "cat-1",
        name: "Spa 60m",
        description: null,
        durationMinutes: 60,
        price: 300000,
        capacity: 4,
        bookingMode: "BOTH",
        isActive: true,
        provider: {
          id: "prov-1",
          name: "Lotus Spa",
          address: null,
          phone: null,
          isActive: true,
        },
        category: {
          id: "cat-1",
          name: "Wellness",
          slug: "wellness",
          isActive: true,
        },
        serviceUnits: [
          {
            id: "unit-1",
            serviceId: "svc-1",
            name: "Suite 1",
            isActive: true,
            createdAt: "2026-12-01T00:00:00.000Z",
            updatedAt: "2026-12-01T00:00:00.000Z",
          },
        ],
        upcomingSchedules: [
          {
            id: "sch-1",
            serviceUnitId: "unit-1",
            startTime: "2027-01-10T09:00:00.000Z",
            endTime: "2027-01-10T10:00:00.000Z",
            capacity: 4,
            bookedCount: 1,
            remainingSeats: 3,
            isActive: true,
            availability: "OPEN",
          },
        ],
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      };

      const adapter: AxiosAdapter = async (config) => {
        captured.push(config);
        return makeResponse(config, 200, detail);
      };
      apiClient.defaults.adapter = adapter;

      const fetched = await getPublicServiceById("svc-1");
      expect(fetched.upcomingSchedules[0].availability).toBe("OPEN");
      expect(captured[0].url).toBe("/services/svc-1");

      await createService({
        providerId: "prov-1",
        categoryId: "cat-1",
        name: "  Spa 60m ",
        description: "   ",
        durationMinutes: 60,
        price: 300000,
        capacity: 4,
        bookingMode: "BOTH",
      });
      expect(captured[1].method).toBe("post");
      expect(captured[1].url).toBe("/services");
      expect(parseBody(captured[1].data)).toEqual({
        providerId: "prov-1",
        categoryId: "cat-1",
        name: "Spa 60m",
        description: null,
        durationMinutes: 60,
        price: 300000,
        capacity: 4,
        bookingMode: "BOTH",
      });

      const unsafeUpdate = {
        providerId: "prov-should-omit",
        name: "Spa 90m",
        description: "",
        price: 450000,
      } as UpdateServicePayload;

      await updateService("svc-1", unsafeUpdate);
      expect(captured[2].method).toBe("patch");
      expect(captured[2].url).toBe("/services/svc-1");
      const updateBody = parseBody(captured[2].data);
      expect(updateBody).toEqual({
        name: "Spa 90m",
        description: null,
        price: 450000,
      });
      expect("providerId" in updateBody).toBe(false);

      await updateServiceStatus("svc-1", { isActive: false });
      expect(captured[3].method).toBe("patch");
      expect(captured[3].url).toBe("/services/svc-1/status");
      expect(parseBody(captured[3].data)).toEqual({ isActive: false });
    });

    it("creates, renames, toggles service units and fetches availability", async () => {
      const captured: InternalAxiosRequestConfig[] = [];
      const unit: ServiceUnit = {
        id: "unit-1",
        serviceId: "svc-1",
        name: "Court 1",
        isActive: true,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      };
      const availability: ServiceAvailabilityResponse = {
        serviceId: "svc-1",
        serviceUnits: [{ id: "unit-1", name: "Court 1", isActive: true }],
        slots: [
          {
            id: "sch-1",
            serviceUnitId: "unit-1",
            startTime: "2027-01-10T09:00:00.000Z",
            endTime: "2027-01-10T10:00:00.000Z",
            capacity: 4,
            bookedCount: 1,
            remainingSeats: 3,
            isActive: true,
            availability: "OPEN",
          },
        ],
      };

      apiClient.defaults.adapter = async (config) => {
        captured.push(config);
        if (config.url?.endsWith("/availability")) {
          return makeResponse(config, 200, availability);
        }
        return makeResponse(config, 200, unit);
      };

      const avail = await getServiceAvailability("svc-1", {
        from: "2027-01-10T00:00",
        to: "2027-01-17T23:59",
      });
      expect(avail).toEqual(availability);
      expect(captured[0].method).toBe("get");
      expect(captured[0].url).toBe("/services/svc-1/availability");
      expect(captured[0].params.from).toMatch(EXPLICIT_ISO_REGEX);
      expect(captured[0].params.to).toMatch(EXPLICIT_ISO_REGEX);

      await createServiceUnit("svc-1", { name: "  Court 1  " });
      expect(captured[1].method).toBe("post");
      expect(captured[1].url).toBe("/services/svc-1/units");
      expect(parseBody(captured[1].data)).toEqual({ name: "Court 1" });

      await updateServiceUnit("svc-1", "unit-1", { name: "  Court A  " });
      expect(captured[2].method).toBe("patch");
      expect(captured[2].url).toBe("/services/svc-1/units/unit-1");
      expect(parseBody(captured[2].data)).toEqual({ name: "Court A" });

      await updateServiceUnitStatus("svc-1", "unit-1", { isActive: false });
      expect(captured[3].method).toBe("patch");
      expect(captured[3].url).toBe("/services/svc-1/units/unit-1/status");
      expect(parseBody(captured[3].data)).toEqual({ isActive: false });
    });
  });

  describe("categories endpoints", () => {
    it("lists and mutates categories without sending slug on update", async () => {
      const captured: InternalAxiosRequestConfig[] = [];
      const cat: Category = {
        id: "cat-1",
        name: "Wellness & Spa",
        slug: "wellness-spa",
        isActive: true,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      };

      const adapter: AxiosAdapter = async (config) => {
        captured.push(config);
        if (config.method === "get") {
          return makeResponse(config, 200, {
            data: [cat],
            meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
          });
        }
        return makeResponse(config, 200, cat);
      };
      apiClient.defaults.adapter = adapter;

      await listPublicCategories({ search: "wellness", page: 1, limit: 20 });
      expect(captured[0].url).toBe("/categories");
      expect(captured[0].params).toEqual({
        search: "wellness",
        page: 1,
        limit: 20,
      });

      await listManageCategories({ isActive: true, search: "" });
      expect(captured[1].url).toBe("/categories/manage");
      expect(captured[1].params).toEqual({ isActive: true });

      await createCategory({ name: "  Wellness & Spa  " });
      expect(captured[2].method).toBe("post");
      expect(captured[2].url).toBe("/categories");
      expect(parseBody(captured[2].data)).toEqual({ name: "Wellness & Spa" });

      const unsafeUpdate = {
        name: "Spa & Recovery",
        slug: "should-be-omitted",
      } as UpdateCategoryPayload;
      await updateCategory("cat-1", unsafeUpdate);
      expect(captured[3].method).toBe("patch");
      expect(captured[3].url).toBe("/categories/cat-1");
      expect(parseBody(captured[3].data)).toEqual({ name: "Spa & Recovery" });
      expect("slug" in parseBody(captured[3].data)).toBe(false);

      await updateCategoryStatus("cat-1", { isActive: false });
      expect(captured[4].url).toBe("/categories/cat-1/status");
      expect(parseBody(captured[4].data)).toEqual({ isActive: false });
    });
  });

  describe("providers endpoints", () => {
    it("lists and mutates providers while handling nullable address and phone", async () => {
      const captured: InternalAxiosRequestConfig[] = [];
      const provider: Provider = {
        id: "prov-1",
        name: "Central Fitness",
        address: null,
        phone: "+84 28 3821 0100",
        isActive: true,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      };

      const adapter: AxiosAdapter = async (config) => {
        captured.push(config);
        if (config.method === "get") {
          return makeResponse(config, 200, {
            data: [provider],
            meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
          });
        }
        return makeResponse(config, 200, provider);
      };
      apiClient.defaults.adapter = adapter;

      await listPublicProviders({ search: "central" });
      expect(captured[0].url).toBe("/providers");
      expect(captured[0].params).toEqual({ search: "central" });

      await listManageProviders({ isActive: false });
      expect(captured[1].url).toBe("/providers/manage");
      expect(captured[1].params).toEqual({ isActive: false });

      await createProvider({
        name: "  Central Fitness  ",
        address: "   ",
        phone: " +84 28 3821 0100 ",
      });
      expect(captured[2].method).toBe("post");
      expect(captured[2].url).toBe("/providers");
      expect(parseBody(captured[2].data)).toEqual({
        name: "Central Fitness",
        address: null,
        phone: "+84 28 3821 0100",
      });

      await updateProvider("prov-1", {
        address: null,
      });
      expect(captured[3].method).toBe("patch");
      expect(captured[3].url).toBe("/providers/prov-1");
      expect(parseBody(captured[3].data)).toEqual({ address: null });
      expect("name" in parseBody(captured[3].data)).toBe(false);
      expect("phone" in parseBody(captured[3].data)).toBe(false);

      await updateProviderStatus("prov-1", { isActive: true });
      expect(captured[4].url).toBe("/providers/prov-1/status");
      expect(parseBody(captured[4].data)).toEqual({ isActive: true });
    });
  });

  describe("schedules endpoints", () => {
    it("lists and mutates schedules with explicit timezone ISO timestamps and omits immutable serviceId", async () => {
      const captured: InternalAxiosRequestConfig[] = [];
      const schedule: ScheduleSummary = {
        id: "sch-1",
        serviceUnitId: "unit-1",
        serviceId: "svc-1",
        startTime: "2027-01-10T09:00:00.000Z",
        endTime: "2027-01-10T10:00:00.000Z",
        capacity: 12,
        bookedCount: 0,
        remainingSeats: 12,
        isActive: true,
        availability: "OPEN",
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
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      };

      const adapter: AxiosAdapter = async (config) => {
        captured.push(config);
        if (config.method === "get") {
          return makeResponse(config, 200, {
            data: [schedule],
            meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
          });
        }
        return makeResponse(config, 200, schedule);
      };
      apiClient.defaults.adapter = adapter;

      await listPublicSchedules({
        serviceId: "svc-1",
        serviceUnitId: "unit-1",
        from: "2027-01-10T00:00",
        to: "",
      });
      expect(captured[0].url).toBe("/schedules");
      expect(captured[0].params.serviceId).toBe("svc-1");
      expect(captured[0].params.serviceUnitId).toBe("unit-1");
      expect(captured[0].params.from).toMatch(EXPLICIT_ISO_REGEX);
      expect("to" in captured[0].params).toBe(false);

      await listManageSchedules({
        isActive: false,
        providerId: "prov-1",
        serviceUnitId: "unit-1",
      });
      expect(captured[1].url).toBe("/schedules/manage");
      expect(captured[1].params).toEqual({
        isActive: false,
        providerId: "prov-1",
        serviceUnitId: "unit-1",
      });

      await createSchedule({
        serviceUnitId: "unit-1",
        startTime: "2027-01-10T09:00",
        capacity: 12,
      });
      expect(captured[2].method).toBe("post");
      expect(captured[2].url).toBe("/schedules");
      const createBody = parseBody(captured[2].data);
      expect(createBody.serviceUnitId).toBe("unit-1");
      expect("serviceId" in createBody).toBe(false);
      expect(createBody.startTime).toMatch(EXPLICIT_ISO_REGEX);
      expect(createBody.capacity).toBe(12);
      expect("endTime" in createBody).toBe(false);

      const unsafeUpdate = {
        serviceId: "svc-should-omit",
        capacity: 8,
        startTime: undefined,
        endTime: undefined,
      } as UpdateSchedulePayload;

      await updateSchedule("sch-1", unsafeUpdate);
      expect(captured[3].method).toBe("patch");
      expect(captured[3].url).toBe("/schedules/sch-1");
      const updateBody = parseBody(captured[3].data);
      expect(updateBody).toEqual({ capacity: 8 });
      expect("serviceId" in updateBody).toBe(false);
      expect("startTime" in updateBody).toBe(false);
      expect("endTime" in updateBody).toBe(false);

      await updateSchedule("sch-1", {
        startTime: "   ",
        endTime: "",
        capacity: 10,
      });
      const blankTimeUpdateBody = parseBody(captured[4].data);
      expect(blankTimeUpdateBody).toEqual({ capacity: 10 });
      expect("startTime" in blankTimeUpdateBody).toBe(false);
      expect("endTime" in blankTimeUpdateBody).toBe(false);

      await updateScheduleStatus("sch-1", { isActive: false });
      expect(captured[5].url).toBe("/schedules/sch-1/status");
      expect(parseBody(captured[5].data)).toEqual({ isActive: false });
    });
  });

  describe("path id encoding", () => {
    it("encodes path id parameters across service, category, provider, and schedule endpoints", async () => {
      const captured: string[] = [];
      apiClient.defaults.adapter = async (config) => {
        captured.push(config.url ?? "");
        return makeResponse(config, 200, {});
      };

      const rawId = "id/with spaces?x=1";
      const encodedId = encodeURIComponent(rawId);

      await getPublicServiceById(rawId);
      await getServiceAvailability(rawId, {
        from: "2027-01-10T00:00",
        to: "2027-01-17T00:00",
      });
      await createServiceUnit(rawId, { name: "Unit 1" });
      await updateServiceUnit(rawId, rawId, { name: "Unit 2" });
      await updateServiceUnitStatus(rawId, rawId, { isActive: false });
      await updateService(rawId, { name: "Updated" });
      await updateServiceStatus(rawId, { isActive: true });
      await updateCategory(rawId, { name: "Updated" });
      await updateCategoryStatus(rawId, { isActive: false });
      await updateProvider(rawId, { name: "Updated" });
      await updateProviderStatus(rawId, { isActive: true });
      await updateSchedule(rawId, { capacity: 5 });
      await updateScheduleStatus(rawId, { isActive: false });

      expect(captured).toEqual([
        `/services/${encodedId}`,
        `/services/${encodedId}/availability`,
        `/services/${encodedId}/units`,
        `/services/${encodedId}/units/${encodedId}`,
        `/services/${encodedId}/units/${encodedId}/status`,
        `/services/${encodedId}`,
        `/services/${encodedId}/status`,
        `/categories/${encodedId}`,
        `/categories/${encodedId}/status`,
        `/providers/${encodedId}`,
        `/providers/${encodedId}/status`,
        `/schedules/${encodedId}`,
        `/schedules/${encodedId}/status`,
      ]);
    });
  });
});
