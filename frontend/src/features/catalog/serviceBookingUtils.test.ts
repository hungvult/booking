import { describe, expect, it } from "vitest";
import type { ServiceUpcomingSchedule } from "./catalogTypes";
import {
  calculateBookingPreview,
  canBuyoutSchedule,
  clampBookingQuantity,
  getMaxQuantityForSlot,
  getScheduleBlockReason,
  isScheduleBookable,
  isServiceAvailable,
  isWithinCancellationFeeWindow,
  sortSchedulesByStartTime,
} from "./serviceBookingUtils";

const NOW_MS = Date.parse("2027-01-10T08:00:00.000Z");

function makeSlot(
  overrides: Partial<ServiceUpcomingSchedule> = {},
): ServiceUpcomingSchedule {
  return {
    id: "sch-1",
    startTime: "2027-01-12T09:00:00.000Z",
    endTime: "2027-01-12T10:00:00.000Z",
    capacity: 6,
    bookedCount: 0,
    remainingSeats: 6,
    isActive: true,
    availability: "OPEN",
    ...overrides,
  };
}

describe("serviceBookingUtils", () => {
  it("sorts schedules ascending by startTime without mutating input", () => {
    const first = makeSlot({
      id: "sch-late",
      startTime: "2027-01-13T09:00:00.000Z",
    });
    const second = makeSlot({
      id: "sch-early",
      startTime: "2027-01-11T09:00:00.000Z",
    });
    const third = makeSlot({
      id: "sch-mid",
      startTime: "2027-01-12T09:00:00.000Z",
    });
    const input = [first, second, third];

    const sorted = sortSchedulesByStartTime(input);
    expect(sorted.map((item) => item.id)).toEqual([
      "sch-early",
      "sch-mid",
      "sch-late",
    ]);
    expect(input.map((item) => item.id)).toEqual([
      "sch-late",
      "sch-early",
      "sch-mid",
    ]);
  });

  it("detects upcoming slots inside the 24-hour cancellation fee window", () => {
    expect(
      isWithinCancellationFeeWindow("2027-01-11T07:59:59.000Z", NOW_MS),
    ).toBe(true);
    expect(
      isWithinCancellationFeeWindow("2027-01-11T08:00:00.000Z", NOW_MS),
    ).toBe(false);
    expect(
      isWithinCancellationFeeWindow("2027-01-10T07:00:00.000Z", NOW_MS),
    ).toBe(false);
  });

  it("blocks disabled, full, past, zero-remaining, and non-empty EXCLUSIVE_ONLY slots", () => {
    expect(
      getScheduleBlockReason(
        makeSlot({ isActive: false }),
        "SHARED_ONLY",
        NOW_MS,
      ),
    ).toBe("Slot is disabled");
    expect(
      getScheduleBlockReason(
        makeSlot({ availability: "DISABLED" }),
        "SHARED_ONLY",
        NOW_MS,
      ),
    ).toBe("Slot is disabled");
    expect(
      getScheduleBlockReason(
        makeSlot({ startTime: "2027-01-10T08:00:00.000Z" }),
        "SHARED_ONLY",
        NOW_MS,
      ),
    ).toBe("Slot has already started");
    expect(
      getScheduleBlockReason(
        makeSlot({ availability: "FULL", remainingSeats: 0, bookedCount: 6 }),
        "SHARED_ONLY",
        NOW_MS,
      ),
    ).toBe("No seats left");
    expect(
      getScheduleBlockReason(
        makeSlot({ remainingSeats: 0 }),
        "SHARED_ONLY",
        NOW_MS,
      ),
    ).toBe("No seats left");
    expect(
      getScheduleBlockReason(
        makeSlot({ bookedCount: 1, remainingSeats: 5 }),
        "EXCLUSIVE_ONLY",
        NOW_MS,
      ),
    ).toBe("Requires empty slot");

    const partialShared = makeSlot({ bookedCount: 2, remainingSeats: 4 });
    expect(isScheduleBookable(partialShared, "SHARED_ONLY", NOW_MS)).toBe(true);
    expect(isScheduleBookable(partialShared, "BOTH", NOW_MS)).toBe(true);
    expect(isScheduleBookable(partialShared, "EXCLUSIVE_ONLY", NOW_MS)).toBe(
      false,
    );
  });

  it("calculates SHARED_ONLY pricing and 1..remainingSeats bounds", () => {
    const slot = makeSlot({ capacity: 10, bookedCount: 7, remainingSeats: 3 });

    expect(getMaxQuantityForSlot(slot, "SHARED_ONLY", false)).toBe(3);
    expect(clampBookingQuantity(5, 3)).toBe(3);
    expect(clampBookingQuantity(0, 3)).toBe(1);

    const summary = calculateBookingPreview({
      unitPrice: 150000,
      bookingMode: "SHARED_ONLY",
      slot,
      quantity: 2,
      buyoutSelected: true,
      nowMs: NOW_MS,
    });

    expect(summary).toEqual({
      isBookable: true,
      blockReason: null,
      isExclusive: false,
      canBuyout: false,
      quantity: 2,
      maxQuantity: 3,
      reservedSeats: 2,
      totalPrice: 300000,
    });
  });

  it("calculates EXCLUSIVE_ONLY flat pricing with 1..slot.capacity party size", () => {
    const emptySlot = makeSlot({
      capacity: 6,
      bookedCount: 0,
      remainingSeats: 6,
    });

    const summary = calculateBookingPreview({
      unitPrice: 900000,
      bookingMode: "EXCLUSIVE_ONLY",
      slot: emptySlot,
      quantity: 4,
      buyoutSelected: false,
      nowMs: NOW_MS,
    });

    expect(summary).toEqual({
      isBookable: true,
      blockReason: null,
      isExclusive: true,
      canBuyout: true,
      quantity: 4,
      maxQuantity: 6,
      reservedSeats: 6,
      totalPrice: 900000,
    });
  });

  it("handles BOTH shared and buyout modes using slot.capacity and blocks buyout when bookedCount > 0", () => {
    const emptySlot = makeSlot({
      capacity: 5,
      bookedCount: 0,
      remainingSeats: 5,
    });
    expect(canBuyoutSchedule(emptySlot, "BOTH", NOW_MS)).toBe(true);

    const buyoutSummary = calculateBookingPreview({
      unitPrice: 300000,
      bookingMode: "BOTH",
      slot: emptySlot,
      quantity: 2,
      buyoutSelected: true,
      nowMs: NOW_MS,
    });

    expect(buyoutSummary).toEqual({
      isBookable: true,
      blockReason: null,
      isExclusive: true,
      canBuyout: true,
      quantity: 2,
      maxQuantity: 5,
      reservedSeats: 5,
      totalPrice: 1500000,
    });

    const partialSlot = makeSlot({
      capacity: 5,
      bookedCount: 1,
      remainingSeats: 4,
    });
    expect(canBuyoutSchedule(partialSlot, "BOTH", NOW_MS)).toBe(false);

    const fallbackShared = calculateBookingPreview({
      unitPrice: 300000,
      bookingMode: "BOTH",
      slot: partialSlot,
      quantity: 3,
      buyoutSelected: true,
      nowMs: NOW_MS,
    });

    expect(fallbackShared).toEqual({
      isBookable: true,
      blockReason: null,
      isExclusive: false,
      canBuyout: false,
      quantity: 3,
      maxQuantity: 4,
      reservedSeats: 3,
      totalPrice: 900000,
    });
  });

  it("blocks slots and buyout when service, provider, or category is inactive", () => {
    const openSlot = makeSlot();

    expect(
      isServiceAvailable({
        isActive: true,
        provider: { isActive: true },
        category: { isActive: true },
      }),
    ).toBe(true);
    expect(
      isServiceAvailable({
        isActive: false,
        provider: { isActive: true },
        category: { isActive: true },
      }),
    ).toBe(false);
    expect(
      isServiceAvailable({
        isActive: true,
        provider: { isActive: false },
        category: { isActive: true },
      }),
    ).toBe(false);
    expect(
      isServiceAvailable({
        isActive: true,
        provider: { isActive: true },
        category: { isActive: false },
      }),
    ).toBe(false);

    expect(getScheduleBlockReason(openSlot, "SHARED_ONLY", NOW_MS, false)).toBe(
      "Service is currently unavailable",
    );
    expect(isScheduleBookable(openSlot, "BOTH", NOW_MS, false)).toBe(false);
    expect(canBuyoutSchedule(openSlot, "BOTH", NOW_MS, false)).toBe(false);

    const preview = calculateBookingPreview({
      unitPrice: 150000,
      bookingMode: "BOTH",
      slot: openSlot,
      quantity: 2,
      buyoutSelected: true,
      nowMs: NOW_MS,
      isServiceBookable: false,
    });

    expect(preview.isBookable).toBe(false);
    expect(preview.canBuyout).toBe(false);
    expect(preview.blockReason).toBe("Service is currently unavailable");
  });
});
