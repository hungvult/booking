import { describe, expect, it } from "vitest";
import type { ServiceUnitRef, ServiceUpcomingSchedule } from "./catalogTypes";
import {
  buildInitialBatchSelectionItem,
  buildLocalWeekDays,
  calculateBookingPreview,
  canBuyoutSchedule,
  clampBookingQuantity,
  computeBatchSummary,
  getLocalDayKey,
  getLocalDayPeriod,
  getMaxQuantityForSlot,
  getScheduleBlockReason,
  groupDaySlotsByUnitAndPeriod,
  isScheduleBookable,
  isServiceAvailable,
  isWithinCancellationFeeWindow,
  pruneAndClampBatchItems,
  sortSchedulesByStartTime,
  updateBatchItem,
} from "./serviceBookingUtils";

const NOW_MS = Date.parse("2027-01-10T08:00:00.000Z");

function makeSlot(
  overrides: Partial<ServiceUpcomingSchedule> = {},
): ServiceUpcomingSchedule {
  return {
    id: "sch-1",
    serviceUnitId: "unit-1",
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

  it("builds 7 local week days, computes local day keys and day periods (<12, 12-17, >=18)", () => {
    const refLocal = new Date(2027, 0, 10, 14, 30, 0, 0);
    const week0 = buildLocalWeekDays(0, refLocal.getTime());
    expect(week0).toHaveLength(7);
    expect(week0[0].dayKey).toBe("2027-01-10");
    expect(week0[0].label).toBe("Today");
    expect(week0[6].dayKey).toBe("2027-01-16");

    const week1 = buildLocalWeekDays(1, refLocal.getTime());
    expect(week1[0].dayKey).toBe("2027-01-17");
    expect(week1[0].label).not.toBe("Today");

    const morningLocal = new Date(2027, 0, 10, 11, 59, 0, 0).toISOString();
    const afternoonStartLocal = new Date(
      2027,
      0,
      10,
      12,
      0,
      0,
      0,
    ).toISOString();
    const afternoonEndLocal = new Date(2027, 0, 10, 17, 59, 0, 0).toISOString();
    const eveningLocal = new Date(2027, 0, 10, 18, 0, 0, 0).toISOString();

    expect(getLocalDayKey(morningLocal)).toBe("2027-01-10");
    expect(getLocalDayPeriod(morningLocal)).toBe("MORNING");
    expect(getLocalDayPeriod(afternoonStartLocal)).toBe("AFTERNOON");
    expect(getLocalDayPeriod(afternoonEndLocal)).toBe("AFTERNOON");
    expect(getLocalDayPeriod(eveningLocal)).toBe("EVENING");
  });

  it("groups day slots by ServiceUnit and period in chronological order", () => {
    const units: ServiceUnitRef[] = [
      { id: "unit-1", name: "Court 1", isActive: true },
      { id: "unit-2", name: "Court 2", isActive: true },
    ];
    const t09 = new Date(2027, 0, 10, 9, 0, 0, 0).toISOString();
    const t08 = new Date(2027, 0, 10, 8, 0, 0, 0).toISOString();
    const t14 = new Date(2027, 0, 10, 14, 0, 0, 0).toISOString();
    const t19 = new Date(2027, 0, 10, 19, 0, 0, 0).toISOString();

    const rows = groupDaySlotsByUnitAndPeriod(units, [
      makeSlot({ id: "s-9", serviceUnitId: "unit-1", startTime: t09 }),
      makeSlot({ id: "s-8", serviceUnitId: "unit-1", startTime: t08 }),
      makeSlot({ id: "s-19", serviceUnitId: "unit-2", startTime: t19 }),
      makeSlot({ id: "s-14", serviceUnitId: "unit-1", startTime: t14 }),
    ]);

    expect(rows).toHaveLength(2);
    expect(rows[0].unit.id).toBe("unit-1");
    expect(rows[0].periods.MORNING.map((s) => s.id)).toEqual(["s-8", "s-9"]);
    expect(rows[0].periods.AFTERNOON.map((s) => s.id)).toEqual(["s-14"]);
    expect(rows[0].periods.EVENING).toEqual([]);

    expect(rows[1].unit.id).toBe("unit-2");
    expect(rows[1].periods.MORNING).toEqual([]);
    expect(rows[1].periods.EVENING.map((s) => s.id)).toEqual(["s-19"]);
  });

  it("manages batch selection items, clamping, totals, and 24h fee window counts", () => {
    const soonSlot = makeSlot({
      id: "sch-soon",
      serviceUnitId: "unit-1",
      startTime: "2027-01-10T18:00:00.000Z",
      endTime: "2027-01-10T19:00:00.000Z",
      capacity: 4,
      bookedCount: 0,
      remainingSeats: 4,
    });
    const laterSlot = makeSlot({
      id: "sch-later",
      serviceUnitId: "unit-2",
      startTime: "2027-01-12T10:00:00.000Z",
      endTime: "2027-01-12T11:00:00.000Z",
      capacity: 4,
      bookedCount: 1,
      remainingSeats: 3,
    });

    const slotMap = new Map<string, ServiceUpcomingSchedule>([
      [soonSlot.id, soonSlot],
      [laterSlot.id, laterSlot],
    ]);

    let items = [
      buildInitialBatchSelectionItem(soonSlot, "BOTH"),
      buildInitialBatchSelectionItem(laterSlot, "BOTH"),
    ];

    items = updateBatchItem(
      items,
      "sch-soon",
      { buyoutSelected: true, quantity: 2 },
      slotMap,
      "BOTH",
    );
    items = updateBatchItem(
      items,
      "sch-later",
      { buyoutSelected: true, quantity: 10 },
      slotMap,
      "BOTH",
    );

    const summary = computeBatchSummary({
      items,
      slotMap,
      unitPrice: 200000,
      bookingMode: "BOTH",
      nowMs: NOW_MS,
      isServiceBookable: true,
    });

    expect(summary.within24hCount).toBe(1);
    expect(summary.totalReservedSeats).toBe(4 + 3);
    expect(summary.totalAmount).toBe(4 * 200000 + 3 * 200000);
    expect(summary.requestItems).toEqual([
      { scheduleId: "sch-soon", quantity: 2, isExclusive: true },
      { scheduleId: "sch-later", quantity: 3, isExclusive: false },
    ]);

    const refreshedSlotMap = new Map<string, ServiceUpcomingSchedule>([
      [
        "sch-later",
        makeSlot({
          id: "sch-later",
          serviceUnitId: "unit-2",
          startTime: "2027-01-12T10:00:00.000Z",
          endTime: "2027-01-12T11:00:00.000Z",
          capacity: 4,
          bookedCount: 2,
          remainingSeats: 2,
        }),
      ],
    ]);
    const pruned = pruneAndClampBatchItems(
      items,
      refreshedSlotMap,
      "BOTH",
      NOW_MS,
      true,
    );
    expect(pruned).toEqual([
      { scheduleId: "sch-later", quantity: 2, buyoutSelected: false },
    ]);
  });
});
