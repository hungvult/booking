import { toUtcDayEndIso, toUtcDayStartIso } from "./bookingApi";
import type { BookingStatus } from "./bookingTypes";

export const CANCELLATION_FREE_WINDOW_MS = 86_400_000;

export interface CancellationPreviewTarget {
  status: BookingStatus;
  totalPrice: number;
  schedule: {
    startTime: string;
  };
}

export interface CancellationPreview {
  canCancel: boolean;
  blockReason: string | null;
  fee: number;
  refundAmount: number;
  isLateFee: boolean;
}

export type UtcRangePreset =
  "last7Days" | "last30Days" | "thisMonthUtc" | "allTime";

export interface UtcDateInputRange {
  fromDate: string;
  toDate: string;
}

export interface ValidatedUtcIsoRange {
  from?: string;
  to?: string;
  error: string | null;
}

const ONE_UTC_DAY_MS = 86_400_000;

function toUtcDateString(utcMs: number): string {
  return new Date(utcMs).toISOString().slice(0, 10);
}

/**
 * Computes customer cancellation eligibility, policy fee, and refund amount
 * matching backend `calculateCustomerCancellationFee`.
 */
export function computeCancellationPreview(
  booking: CancellationPreviewTarget,
  referenceNowMs = Date.now(),
): CancellationPreview {
  if (booking.status !== "PENDING" && booking.status !== "CONFIRMED") {
    return {
      canCancel: false,
      blockReason: "Booking can no longer be cancelled.",
      fee: 0,
      refundAmount: 0,
      isLateFee: false,
    };
  }

  const startMs = Date.parse(booking.schedule.startTime);
  const msUntilStart = startMs - referenceNowMs;
  if (!Number.isFinite(startMs) || msUntilStart <= 0) {
    return {
      canCancel: false,
      blockReason: "Cannot cancel after start time.",
      fee: 0,
      refundAmount: 0,
      isLateFee: false,
    };
  }

  const totalPrice = Number.isFinite(booking.totalPrice)
    ? Math.max(0, Math.trunc(booking.totalPrice))
    : 0;

  let fee = 0;
  if (
    booking.status === "CONFIRMED" &&
    msUntilStart < CANCELLATION_FREE_WINDOW_MS
  ) {
    fee = Number((BigInt(totalPrice) + 1n) / 2n);
  }

  const refundAmount = Math.max(0, totalPrice - fee);
  return {
    canCancel: true,
    blockReason: null,
    fee,
    refundAmount,
    isLateFee: fee > 0,
  };
}

/** Staff/admin may confirm or reject only `PENDING` bookings (no wall-clock restriction). */
export function canConfirmOrReject(status: BookingStatus): boolean {
  return status === "PENDING";
}

/** Staff/admin may complete only `CONFIRMED` bookings (no wall-clock restriction). */
export function canComplete(status: BookingStatus): boolean {
  return status === "CONFIRMED";
}

/** Staff/admin may cancel `PENDING` or `CONFIRMED` bookings at 0% fee (no wall-clock restriction). */
export function canStaffCancel(status: BookingStatus): boolean {
  return status === "PENDING" || status === "CONFIRMED";
}

/** Computes `YYYY-MM-DD` UTC date range inputs for report and booking filters. */
export function getUtcDateRangePreset(
  preset: UtcRangePreset,
  referenceNowMs = Date.now(),
): UtcDateInputRange {
  if (preset === "allTime") {
    return { fromDate: "", toDate: "" };
  }

  const ref = new Date(referenceNowMs);
  const todayUtcMs = Date.UTC(
    ref.getUTCFullYear(),
    ref.getUTCMonth(),
    ref.getUTCDate(),
  );
  const toDate = toUtcDateString(todayUtcMs);

  if (preset === "last7Days") {
    return {
      fromDate: toUtcDateString(todayUtcMs - 6 * ONE_UTC_DAY_MS),
      toDate,
    };
  }

  if (preset === "last30Days") {
    return {
      fromDate: toUtcDateString(todayUtcMs - 29 * ONE_UTC_DAY_MS),
      toDate,
    };
  }

  const monthStartUtcMs = Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), 1);
  return {
    fromDate: toUtcDateString(monthStartUtcMs),
    toDate,
  };
}

/** Validates optional `YYYY-MM-DD` UTC filter bounds and builds ISO day-boundary parameters. */
export function buildValidatedUtcRange(
  fromDate: string,
  toDate: string,
): ValidatedUtcIsoRange {
  const trimmedFrom = fromDate.trim();
  const trimmedTo = toDate.trim();

  let fromIso: string | undefined;
  let toIso: string | undefined;

  if (trimmedFrom) {
    try {
      fromIso = toUtcDayStartIso(trimmedFrom);
    } catch {
      return { error: "Enter a valid date." };
    }
  }

  if (trimmedTo) {
    try {
      toIso = toUtcDayEndIso(trimmedTo);
    } catch {
      return { error: "Enter a valid date." };
    }
  }

  if (trimmedFrom && trimmedTo && trimmedFrom > trimmedTo) {
    return { error: "Start date must be on or before end date." };
  }

  return {
    from: fromIso,
    to: toIso,
    error: null,
  };
}

/** Returns a concise validation error when `fromDate`/`toDate` are invalid or inverted. */
export function validateDateRange(
  fromDate: string,
  toDate: string,
): string | null {
  return buildValidatedUtcRange(fromDate, toDate).error;
}
