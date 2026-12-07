import { apiClient } from "../../api/client";
import { cleanQueryParams, toExplicitIsoString } from "../catalog/catalogApi";
import type { PaginatedResponse } from "../catalog/catalogTypes";
import type {
  BatchBookingResponse,
  BookingSummary,
  BookingsReportQuery,
  BookingsReportResponse,
  CreateBatchBookingRequest,
  CreateBookingRequest,
  ListMyBookingsQuery,
  ManageListBookingsQuery,
} from "./bookingTypes";

const CALENDAR_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function assertValidCalendarDate(dateStr: string): string {
  const trimmed = dateStr.trim();
  const match = CALENDAR_DATE_REGEX.exec(trimmed);
  if (!match) {
    throw new RangeError(`Invalid UTC date string: "${dateStr}"`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));

  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid calendar date: "${dateStr}"`);
  }

  return trimmed;
}

/** Formats a `YYYY-MM-DD` date string as the UTC start-of-day ISO timestamp (`T00:00:00.000Z`). */
export function toUtcDayStartIso(dateStr: string): string {
  return `${assertValidCalendarDate(dateStr)}T00:00:00.000Z`;
}

/** Formats a `YYYY-MM-DD` date string as the UTC end-of-day ISO timestamp (`T23:59:59.999Z`). */
export function toUtcDayEndIso(dateStr: string): string {
  return `${assertValidCalendarDate(dateStr)}T23:59:59.999Z`;
}

function normalizeBookingRangeParams(
  params: Record<string, string | number | boolean>,
): Record<string, string | number | boolean> {
  if (typeof params.from === "string") {
    params.from = toExplicitIsoString(params.from);
  }
  if (typeof params.to === "string") {
    params.to = toExplicitIsoString(params.to);
  }
  return params;
}

async function transitionManagedBooking(
  id: string,
  action: "confirm" | "reject" | "complete" | "cancel",
): Promise<BookingSummary> {
  const response = await apiClient.patch<BookingSummary>(
    `/bookings/${encodeURIComponent(id)}/${action}`,
  );
  return response.data;
}

function normalizeBookingItem(
  payload: CreateBookingRequest,
): CreateBookingRequest {
  const item: CreateBookingRequest = {
    scheduleId: payload.scheduleId,
    quantity: Math.trunc(payload.quantity),
  };
  if (payload.isExclusive !== undefined) {
    item.isExclusive = payload.isExclusive;
  }
  return item;
}

/** Creates a customer booking for an upcoming active schedule slot (`POST /bookings`). */
export async function createBooking(
  payload: CreateBookingRequest,
): Promise<BookingSummary> {
  const response = await apiClient.post<BookingSummary>(
    "/bookings",
    normalizeBookingItem(payload),
  );
  return response.data;
}

/** Creates an atomic batch of customer bookings across 1..20 unique slots (`POST /bookings/batch`). */
export async function createBatchBooking(
  payload: CreateBatchBookingRequest,
): Promise<BatchBookingResponse> {
  const response = await apiClient.post<BatchBookingResponse>(
    "/bookings/batch",
    { items: payload.items.map(normalizeBookingItem) },
  );
  return response.data;
}

/** Lists bookings owned by the authenticated customer (`GET /bookings/me`). */
export async function listMyBookings(
  query?: ListMyBookingsQuery,
): Promise<PaginatedResponse<BookingSummary>> {
  const whitelisted: ListMyBookingsQuery | undefined = query
    ? {
        status: query.status,
        from: query.from,
        to: query.to,
        page: query.page,
        limit: query.limit,
      }
    : undefined;

  const response = await apiClient.get<PaginatedResponse<BookingSummary>>(
    "/bookings/me",
    { params: normalizeBookingRangeParams(cleanQueryParams(whitelisted)) },
  );
  return response.data;
}

/** Fetches a single booking owned by the authenticated customer (`GET /bookings/me/:id`). */
export async function getMyBookingById(id: string): Promise<BookingSummary> {
  const response = await apiClient.get<BookingSummary>(
    `/bookings/me/${encodeURIComponent(id)}`,
  );
  return response.data;
}

/** Cancels a PENDING or CONFIRMED booking owned by the authenticated customer (`PATCH /bookings/me/:id/cancel`). */
export async function cancelMyBooking(id: string): Promise<BookingSummary> {
  const response = await apiClient.patch<BookingSummary>(
    `/bookings/me/${encodeURIComponent(id)}/cancel`,
  );
  return response.data;
}

/** Lists all bookings for staff/admin queue management (`GET /bookings`). */
export async function listManageBookings(
  query?: ManageListBookingsQuery,
): Promise<PaginatedResponse<BookingSummary>> {
  const whitelisted: ManageListBookingsQuery | undefined = query
    ? {
        status: query.status,
        from: query.from,
        to: query.to,
        customerId: query.customerId,
        serviceId: query.serviceId,
        serviceUnitId: query.serviceUnitId,
        providerId: query.providerId,
        scheduleId: query.scheduleId,
        page: query.page,
        limit: query.limit,
      }
    : undefined;

  const response = await apiClient.get<PaginatedResponse<BookingSummary>>(
    "/bookings",
    { params: normalizeBookingRangeParams(cleanQueryParams(whitelisted)) },
  );
  return response.data;
}

/** Fetches any booking by ID for staff/admin queue inspection (`GET /bookings/:id`). */
export async function getManageBookingById(
  id: string,
): Promise<BookingSummary> {
  const response = await apiClient.get<BookingSummary>(
    `/bookings/${encodeURIComponent(id)}`,
  );
  return response.data;
}

/** Confirms a PENDING booking as staff/admin (`PATCH /bookings/:id/confirm`). */
export function confirmBooking(id: string): Promise<BookingSummary> {
  return transitionManagedBooking(id, "confirm");
}

/** Rejects a PENDING booking as staff/admin (`PATCH /bookings/:id/reject`). */
export function rejectBooking(id: string): Promise<BookingSummary> {
  return transitionManagedBooking(id, "reject");
}

/** Marks a CONFIRMED booking as COMPLETED as staff/admin (`PATCH /bookings/:id/complete`). */
export function completeBooking(id: string): Promise<BookingSummary> {
  return transitionManagedBooking(id, "complete");
}

/** Cancels a PENDING or CONFIRMED booking as staff/admin with 0% fee (`PATCH /bookings/:id/cancel`). */
export function cancelManagedBooking(id: string): Promise<BookingSummary> {
  return transitionManagedBooking(id, "cancel");
}

/** Fetches operational booking and revenue aggregates (`GET /reports/bookings`). */
export async function getBookingsReport(
  query?: BookingsReportQuery,
): Promise<BookingsReportResponse> {
  const whitelisted: BookingsReportQuery | undefined = query
    ? {
        from: query.from,
        to: query.to,
      }
    : undefined;

  const response = await apiClient.get<BookingsReportResponse>(
    "/reports/bookings",
    { params: normalizeBookingRangeParams(cleanQueryParams(whitelisted)) },
  );
  return response.data;
}
