import { apiClient } from "../../api/client";
import type {
  Category,
  CreateCategoryPayload,
  CreateProviderPayload,
  CreateSchedulePayload,
  CreateServicePayload,
  CreateServiceUnitPayload,
  ManageListCategoriesParams,
  ManageListProvidersParams,
  ManageListSchedulesParams,
  ManageListServicesParams,
  PaginatedResponse,
  Provider,
  PublicListCategoriesParams,
  PublicListProvidersParams,
  PublicListSchedulesParams,
  PublicListServicesParams,
  ScheduleSummary,
  ServiceAvailabilityParams,
  ServiceAvailabilityResponse,
  ServiceDetail,
  ServiceSummary,
  ServiceUnit,
  UpdateCatalogStatusPayload,
  UpdateCategoryPayload,
  UpdateProviderPayload,
  UpdateSchedulePayload,
  UpdateServicePayload,
  UpdateServiceUnitPayload,
} from "./catalogTypes";

const EXPLICIT_TIMEZONE_ISO_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

const MIN_LIMIT = 1;
const MAX_LIMIT = 50;

/**
 * Converts a Date or local/offset date-time string into an explicit-timezone ISO-8601
 * string accepted by backend `@IsExplicitTimezoneIso8601()` validation.
 */
export function toExplicitIsoString(input: Date | string): string {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) {
      throw new RangeError("Invalid Date instance");
    }
    return input.toISOString();
  }

  const trimmed = input.trim();
  if (!trimmed) {
    throw new RangeError("Date/time string must not be empty");
  }

  if (
    EXPLICIT_TIMEZONE_ISO_REGEX.test(trimmed) &&
    !Number.isNaN(Date.parse(trimmed))
  ) {
    return trimmed;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new RangeError(`Invalid date/time string: "${input}"`);
  }

  return parsed.toISOString();
}

/** Strips empty/null/non-finite query fields and bounds `page` and `limit` (1..50). */
export function cleanQueryParams<T extends object>(
  params?: T,
): Record<string, string | number | boolean> {
  if (!params) {
    return {};
  }

  const cleaned: Record<string, string | number | boolean> = {};

  for (const [key, rawValue] of Object.entries(params)) {
    if (rawValue === undefined || rawValue === null) {
      continue;
    }

    if (typeof rawValue === "string") {
      const trimmed = rawValue.trim();
      if (trimmed.length > 0) {
        cleaned[key] = trimmed;
      }
      continue;
    }

    if (typeof rawValue === "number") {
      if (!Number.isFinite(rawValue)) {
        continue;
      }
      if (key === "limit") {
        cleaned[key] = Math.min(
          MAX_LIMIT,
          Math.max(MIN_LIMIT, Math.trunc(rawValue)),
        );
      } else if (key === "page") {
        cleaned[key] = Math.max(1, Math.trunc(rawValue));
      } else {
        cleaned[key] = rawValue;
      }
      continue;
    }

    if (typeof rawValue === "boolean") {
      cleaned[key] = rawValue;
    }
  }

  return cleaned;
}

function normalizeOptionalNullableText(
  value: string | null | undefined,
): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeScheduleRangeParams(
  params?: ManageListSchedulesParams,
): Record<string, string | number | boolean> {
  const whitelisted: ManageListSchedulesParams | undefined = params
    ? {
        page: params.page,
        limit: params.limit,
        serviceId: params.serviceId,
        serviceUnitId: params.serviceUnitId,
        providerId: params.providerId,
        isActive: params.isActive,
        from: params.from,
        to: params.to,
      }
    : undefined;
  const cleaned = cleanQueryParams(whitelisted);
  if (typeof cleaned.from === "string") {
    cleaned.from = toExplicitIsoString(cleaned.from);
  }
  if (typeof cleaned.to === "string") {
    cleaned.to = toExplicitIsoString(cleaned.to);
  }
  return cleaned;
}

export async function listPublicServices(
  params?: PublicListServicesParams,
): Promise<PaginatedResponse<ServiceSummary>> {
  const response = await apiClient.get<PaginatedResponse<ServiceSummary>>(
    "/services",
    { params: cleanQueryParams(params) },
  );
  return response.data;
}

export async function listManageServices(
  params?: ManageListServicesParams,
): Promise<PaginatedResponse<ServiceSummary>> {
  const response = await apiClient.get<PaginatedResponse<ServiceSummary>>(
    "/services/manage",
    { params: cleanQueryParams(params) },
  );
  return response.data;
}

export async function getPublicServiceById(id: string): Promise<ServiceDetail> {
  const response = await apiClient.get<ServiceDetail>(
    `/services/${encodeURIComponent(id)}`,
  );
  return response.data;
}

export async function getServiceAvailability(
  serviceId: string,
  params: ServiceAvailabilityParams,
): Promise<ServiceAvailabilityResponse> {
  const response = await apiClient.get<ServiceAvailabilityResponse>(
    `/services/${encodeURIComponent(serviceId)}/availability`,
    {
      params: {
        from: toExplicitIsoString(params.from),
        to: toExplicitIsoString(params.to),
      },
    },
  );
  return response.data;
}

export async function createServiceUnit(
  serviceId: string,
  payload: CreateServiceUnitPayload,
): Promise<ServiceUnit> {
  const response = await apiClient.post<ServiceUnit>(
    `/services/${encodeURIComponent(serviceId)}/units`,
    { name: payload.name.trim() },
  );
  return response.data;
}

export async function updateServiceUnit(
  serviceId: string,
  unitId: string,
  payload: UpdateServiceUnitPayload,
): Promise<ServiceUnit> {
  const response = await apiClient.patch<ServiceUnit>(
    `/services/${encodeURIComponent(serviceId)}/units/${encodeURIComponent(unitId)}`,
    { name: payload.name.trim() },
  );
  return response.data;
}

export async function updateServiceUnitStatus(
  serviceId: string,
  unitId: string,
  payload: UpdateCatalogStatusPayload,
): Promise<ServiceUnit> {
  const response = await apiClient.patch<ServiceUnit>(
    `/services/${encodeURIComponent(serviceId)}/units/${encodeURIComponent(unitId)}/status`,
    { isActive: payload.isActive },
  );
  return response.data;
}

export async function createService(
  payload: CreateServicePayload,
): Promise<ServiceSummary> {
  const body: CreateServicePayload = {
    providerId: payload.providerId,
    categoryId: payload.categoryId,
    name: payload.name.trim(),
    durationMinutes: payload.durationMinutes,
    price: payload.price,
    capacity: payload.capacity,
    bookingMode: payload.bookingMode,
  };
  const description = normalizeOptionalNullableText(payload.description);
  if (description !== undefined) {
    body.description = description;
  }

  const response = await apiClient.post<ServiceSummary>("/services", body);
  return response.data;
}

export async function updateService(
  id: string,
  payload: UpdateServicePayload,
): Promise<ServiceSummary> {
  const body: UpdateServicePayload = {};
  if (payload.categoryId !== undefined) {
    body.categoryId = payload.categoryId;
  }
  if (payload.name !== undefined) {
    body.name = payload.name.trim();
  }
  const description = normalizeOptionalNullableText(payload.description);
  if (description !== undefined) {
    body.description = description;
  }
  if (payload.durationMinutes !== undefined) {
    body.durationMinutes = payload.durationMinutes;
  }
  if (payload.price !== undefined) {
    body.price = payload.price;
  }
  if (payload.capacity !== undefined) {
    body.capacity = payload.capacity;
  }
  if (payload.bookingMode !== undefined) {
    body.bookingMode = payload.bookingMode;
  }

  const response = await apiClient.patch<ServiceSummary>(
    `/services/${encodeURIComponent(id)}`,
    body,
  );
  return response.data;
}

export async function updateServiceStatus(
  id: string,
  payload: UpdateCatalogStatusPayload,
): Promise<ServiceSummary> {
  const response = await apiClient.patch<ServiceSummary>(
    `/services/${encodeURIComponent(id)}/status`,
    { isActive: payload.isActive },
  );
  return response.data;
}

export async function listPublicCategories(
  params?: PublicListCategoriesParams,
): Promise<PaginatedResponse<Category>> {
  const response = await apiClient.get<PaginatedResponse<Category>>(
    "/categories",
    { params: cleanQueryParams(params) },
  );
  return response.data;
}

export async function listManageCategories(
  params?: ManageListCategoriesParams,
): Promise<PaginatedResponse<Category>> {
  const response = await apiClient.get<PaginatedResponse<Category>>(
    "/categories/manage",
    { params: cleanQueryParams(params) },
  );
  return response.data;
}

export async function createCategory(
  payload: CreateCategoryPayload,
): Promise<Category> {
  const response = await apiClient.post<Category>("/categories", {
    name: payload.name.trim(),
  });
  return response.data;
}

export async function updateCategory(
  id: string,
  payload: UpdateCategoryPayload,
): Promise<Category> {
  const response = await apiClient.patch<Category>(
    `/categories/${encodeURIComponent(id)}`,
    {
      name: payload.name.trim(),
    },
  );
  return response.data;
}

export async function updateCategoryStatus(
  id: string,
  payload: UpdateCatalogStatusPayload,
): Promise<Category> {
  const response = await apiClient.patch<Category>(
    `/categories/${encodeURIComponent(id)}/status`,
    {
      isActive: payload.isActive,
    },
  );
  return response.data;
}

export async function listPublicProviders(
  params?: PublicListProvidersParams,
): Promise<PaginatedResponse<Provider>> {
  const response = await apiClient.get<PaginatedResponse<Provider>>(
    "/providers",
    { params: cleanQueryParams(params) },
  );
  return response.data;
}

export async function listManageProviders(
  params?: ManageListProvidersParams,
): Promise<PaginatedResponse<Provider>> {
  const response = await apiClient.get<PaginatedResponse<Provider>>(
    "/providers/manage",
    { params: cleanQueryParams(params) },
  );
  return response.data;
}

export async function createProvider(
  payload: CreateProviderPayload,
): Promise<Provider> {
  const body: CreateProviderPayload = {
    name: payload.name.trim(),
  };
  const address = normalizeOptionalNullableText(payload.address);
  if (address !== undefined) {
    body.address = address;
  }
  const phone = normalizeOptionalNullableText(payload.phone);
  if (phone !== undefined) {
    body.phone = phone;
  }

  const response = await apiClient.post<Provider>("/providers", body);
  return response.data;
}

export async function updateProvider(
  id: string,
  payload: UpdateProviderPayload,
): Promise<Provider> {
  const body: UpdateProviderPayload = {};
  if (payload.name !== undefined) {
    body.name = payload.name.trim();
  }
  const address = normalizeOptionalNullableText(payload.address);
  if (address !== undefined) {
    body.address = address;
  }
  const phone = normalizeOptionalNullableText(payload.phone);
  if (phone !== undefined) {
    body.phone = phone;
  }

  const response = await apiClient.patch<Provider>(
    `/providers/${encodeURIComponent(id)}`,
    body,
  );
  return response.data;
}

export async function updateProviderStatus(
  id: string,
  payload: UpdateCatalogStatusPayload,
): Promise<Provider> {
  const response = await apiClient.patch<Provider>(
    `/providers/${encodeURIComponent(id)}/status`,
    {
      isActive: payload.isActive,
    },
  );
  return response.data;
}

export async function listPublicSchedules(
  params?: PublicListSchedulesParams,
): Promise<PaginatedResponse<ScheduleSummary>> {
  const response = await apiClient.get<PaginatedResponse<ScheduleSummary>>(
    "/schedules",
    { params: normalizeScheduleRangeParams(params) },
  );
  return response.data;
}

export async function listManageSchedules(
  params?: ManageListSchedulesParams,
): Promise<PaginatedResponse<ScheduleSummary>> {
  const response = await apiClient.get<PaginatedResponse<ScheduleSummary>>(
    "/schedules/manage",
    { params: normalizeScheduleRangeParams(params) },
  );
  return response.data;
}

export async function createSchedule(
  payload: CreateSchedulePayload,
): Promise<ScheduleSummary> {
  const body: CreateSchedulePayload = {
    serviceUnitId: payload.serviceUnitId,
    startTime: toExplicitIsoString(payload.startTime),
  };
  if (payload.endTime !== undefined && payload.endTime.trim().length > 0) {
    body.endTime = toExplicitIsoString(payload.endTime);
  }
  if (payload.capacity !== undefined) {
    body.capacity = payload.capacity;
  }

  const response = await apiClient.post<ScheduleSummary>("/schedules", body);
  return response.data;
}

export async function updateSchedule(
  id: string,
  payload: UpdateSchedulePayload,
): Promise<ScheduleSummary> {
  const body: UpdateSchedulePayload = {};
  if (payload.startTime !== undefined && payload.startTime.trim().length > 0) {
    body.startTime = toExplicitIsoString(payload.startTime);
  }
  if (payload.endTime !== undefined && payload.endTime.trim().length > 0) {
    body.endTime = toExplicitIsoString(payload.endTime);
  }
  if (payload.capacity !== undefined) {
    body.capacity = payload.capacity;
  }

  const response = await apiClient.patch<ScheduleSummary>(
    `/schedules/${encodeURIComponent(id)}`,
    body,
  );
  return response.data;
}

export async function updateScheduleStatus(
  id: string,
  payload: UpdateCatalogStatusPayload,
): Promise<ScheduleSummary> {
  const response = await apiClient.patch<ScheduleSummary>(
    `/schedules/${encodeURIComponent(id)}/status`,
    { isActive: payload.isActive },
  );
  return response.data;
}
