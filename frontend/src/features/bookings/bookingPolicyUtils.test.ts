import { describe, expect, it } from "vitest";
import {
  CANCELLATION_FREE_WINDOW_MS,
  buildValidatedUtcRange,
  canComplete,
  canConfirmOrReject,
  canStaffCancel,
  computeCancellationPreview,
  getUtcDateRangePreset,
  validateDateRange,
} from "./bookingPolicyUtils";
import { BOOKING_STATUSES } from "./bookingTypes";

describe("bookingPolicyUtils", () => {
  describe("computeCancellationPreview", () => {
    const startIso = "2027-01-10T12:00:00.000Z";
    const startMs = Date.parse(startIso);

    it("uses an 86,400,000 ms (24h) free-cancellation window", () => {
      expect(CANCELLATION_FREE_WINDOW_MS).toBe(86_400_000);
    });

    it("charges 0 fee for PENDING bookings even within 24 hours of startTime", () => {
      const preview = computeCancellationPreview(
        {
          status: "PENDING",
          totalPrice: 300000,
          schedule: { startTime: startIso },
        },
        startMs - 60_000,
      );

      expect(preview).toEqual({
        canCancel: true,
        blockReason: null,
        fee: 0,
        refundAmount: 300000,
        isLateFee: false,
      });
    });

    it("charges 0 fee for CONFIRMED bookings at or beyond 24 hours before startTime", () => {
      const exactBoundary = computeCancellationPreview(
        {
          status: "CONFIRMED",
          totalPrice: 300000,
          schedule: { startTime: startIso },
        },
        startMs - CANCELLATION_FREE_WINDOW_MS,
      );

      expect(exactBoundary).toEqual({
        canCancel: true,
        blockReason: null,
        fee: 0,
        refundAmount: 300000,
        isLateFee: false,
      });
    });

    it("charges BigInt half-up 50% fee for CONFIRMED bookings strictly inside 24 hours", () => {
      const oddAmount = computeCancellationPreview(
        {
          status: "CONFIRMED",
          totalPrice: 150001,
          schedule: { startTime: startIso },
        },
        startMs - CANCELLATION_FREE_WINDOW_MS + 1,
      );

      expect(oddAmount).toEqual({
        canCancel: true,
        blockReason: null,
        fee: 75001,
        refundAmount: 75000,
        isLateFee: true,
      });

      const oneDong = computeCancellationPreview(
        {
          status: "CONFIRMED",
          totalPrice: 1,
          schedule: { startTime: startIso },
        },
        startMs - 1_000,
      );

      expect(oneDong).toEqual({
        canCancel: true,
        blockReason: null,
        fee: 1,
        refundAmount: 0,
        isLateFee: true,
      });

      const zeroDong = computeCancellationPreview(
        {
          status: "CONFIRMED",
          totalPrice: 0,
          schedule: { startTime: startIso },
        },
        startMs - 1_000,
      );

      expect(zeroDong).toEqual({
        canCancel: true,
        blockReason: null,
        fee: 0,
        refundAmount: 0,
        isLateFee: false,
      });
    });

    it("blocks cancellation at or after startTime", () => {
      const atStart = computeCancellationPreview(
        {
          status: "CONFIRMED",
          totalPrice: 300000,
          schedule: { startTime: startIso },
        },
        startMs,
      );

      expect(atStart.canCancel).toBe(false);
      expect(atStart.blockReason).toBe("Cannot cancel after start time.");
      expect(atStart.fee).toBe(0);
      expect(atStart.refundAmount).toBe(0);

      const pastStart = computeCancellationPreview(
        {
          status: "PENDING",
          totalPrice: 300000,
          schedule: { startTime: startIso },
        },
        startMs + 60_000,
      );

      expect(pastStart.canCancel).toBe(false);
      expect(pastStart.blockReason).toBe("Cannot cancel after start time.");
    });

    it("blocks cancellation for terminal statuses", () => {
      for (const status of ["REJECTED", "CANCELLED", "COMPLETED"] as const) {
        const preview = computeCancellationPreview(
          {
            status,
            totalPrice: 300000,
            schedule: { startTime: startIso },
          },
          startMs - 48 * 60 * 60 * 1000,
        );
        expect(preview.canCancel).toBe(false);
        expect(preview.blockReason).toBeTruthy();
        expect(preview.fee).toBe(0);
      }
    });
  });

  describe("staff lifecycle transition predicates", () => {
    it("evaluates confirm/reject, complete, and staff cancel strictly by status", () => {
      const expected = {
        PENDING: { confirmReject: true, complete: false, cancel: true },
        CONFIRMED: { confirmReject: false, complete: true, cancel: true },
        REJECTED: { confirmReject: false, complete: false, cancel: false },
        CANCELLED: { confirmReject: false, complete: false, cancel: false },
        COMPLETED: { confirmReject: false, complete: false, cancel: false },
      };

      for (const status of BOOKING_STATUSES) {
        expect(canConfirmOrReject(status)).toBe(expected[status].confirmReject);
        expect(canComplete(status)).toBe(expected[status].complete);
        expect(canStaffCancel(status)).toBe(expected[status].cancel);
      }
    });
  });

  describe("UTC date range presets and validation", () => {
    it("builds UTC date presets cleanly across month and year boundaries", () => {
      const refMs = Date.parse("2027-01-10T22:15:00.000Z");

      expect(getUtcDateRangePreset("last7Days", refMs)).toEqual({
        fromDate: "2027-01-04",
        toDate: "2027-01-10",
      });
      expect(getUtcDateRangePreset("last30Days", refMs)).toEqual({
        fromDate: "2026-12-12",
        toDate: "2027-01-10",
      });
      expect(getUtcDateRangePreset("thisMonthUtc", refMs)).toEqual({
        fromDate: "2027-01-01",
        toDate: "2027-01-10",
      });
      expect(getUtcDateRangePreset("allTime", refMs)).toEqual({
        fromDate: "",
        toDate: "",
      });
    });

    it("validates date strings and enforces fromDate <= toDate", () => {
      expect(validateDateRange("", "")).toBeNull();
      expect(validateDateRange("2027-01-01", "")).toBeNull();
      expect(validateDateRange("", "2027-01-31")).toBeNull();
      expect(validateDateRange("2027-01-10", "2027-01-10")).toBeNull();
      expect(validateDateRange("2027-01-11", "2027-01-10")).toBe(
        "Start date must be on or before end date.",
      );
      expect(validateDateRange("2027-02-30", "2027-03-01")).toBe(
        "Enter a valid date.",
      );
    });

    it("builds UTC ISO day boundaries when valid and surfaces validation error when invalid", () => {
      expect(buildValidatedUtcRange("2027-01-01", "2027-01-31")).toEqual({
        from: "2027-01-01T00:00:00.000Z",
        to: "2027-01-31T23:59:59.999Z",
        error: null,
      });

      expect(buildValidatedUtcRange("", "")).toEqual({
        from: undefined,
        to: undefined,
        error: null,
      });

      expect(buildValidatedUtcRange("2027-02-10", "2027-02-01")).toEqual({
        from: undefined,
        to: undefined,
        error: "Start date must be on or before end date.",
      });
    });
  });
});
