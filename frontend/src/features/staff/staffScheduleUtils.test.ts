import { describe, expect, it } from "vitest";
import type { ScheduleSummary } from "../catalog/catalogTypes";
import {
  buildScheduleUpdatePayload,
  computeDefaultEndIso,
  parseDateTimeLocalToMs,
  toDateTimeLocalInput,
} from "./staffScheduleUtils";

function makeSlot(overrides: Partial<ScheduleSummary> = {}): ScheduleSummary {
  return {
    id: "sch-1",
    serviceUnitId: "unit-1",
    serviceId: "svc-1",
    startTime: "2027-01-10T09:00:00.000Z",
    endTime: "2027-01-10T10:00:00.000Z",
    capacity: 10,
    bookedCount: 0,
    remainingSeats: 10,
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
      provider: { id: "prov-1", name: "Central Fitness", isActive: true },
      category: {
        id: "cat-1",
        name: "Fitness",
        slug: "fitness",
        isActive: true,
      },
    },
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("staffScheduleUtils", () => {
  it("computes default end time from start local input and service durationMinutes", () => {
    const startLocal = "2027-01-10T09:00";
    const startMs = parseDateTimeLocalToMs(startLocal);
    expect(startMs).not.toBeNull();

    const endIso = computeDefaultEndIso(startLocal, 90);
    expect(endIso).toBe(new Date((startMs ?? 0) + 90 * 60_000).toISOString());
    expect(computeDefaultEndIso("", 60)).toBeNull();
  });

  it("omits startTime and endTime on capacity-only edits to prevent false 409 conflicts", () => {
    const slot = makeSlot({ bookedCount: 0, capacity: 10 });
    const result = buildScheduleUpdatePayload(slot, {
      startLocal: toDateTimeLocalInput(slot.startTime),
      endLocal: toDateTimeLocalInput(slot.endTime),
      capacityInput: "14",
    });

    expect(result).toEqual({
      payload: { capacity: 14 },
    });
  });

  it("includes only changed time fields when slot has 0 booked seats", () => {
    const slot = makeSlot({ bookedCount: 0, capacity: 10 });
    const initialEnd = toDateTimeLocalInput(slot.endTime);
    const nextStart = toDateTimeLocalInput("2027-01-10T08:30:00.000Z");

    const result = buildScheduleUpdatePayload(slot, {
      startLocal: nextStart,
      endLocal: initialEnd,
      capacityInput: "10",
    });

    expect("payload" in result).toBe(true);
    if ("payload" in result) {
      expect(result.payload.startTime).toBeTruthy();
      expect(result.payload.endTime).toBeUndefined();
    }
  });

  it("omits time fields when bookedCount > 0 and rejects capacity below bookedCount", () => {
    const slot = makeSlot({ bookedCount: 4, capacity: 10 });

    const invalid = buildScheduleUpdatePayload(slot, {
      startLocal: toDateTimeLocalInput("2027-01-11T09:00:00.000Z"),
      endLocal: toDateTimeLocalInput("2027-01-11T10:00:00.000Z"),
      capacityInput: "3",
    });
    expect("error" in invalid).toBe(true);

    const valid = buildScheduleUpdatePayload(slot, {
      startLocal: toDateTimeLocalInput("2027-01-11T09:00:00.000Z"),
      endLocal: toDateTimeLocalInput("2027-01-11T10:00:00.000Z"),
      capacityInput: "8",
    });
    expect(valid).toEqual({
      payload: { capacity: 8 },
    });
  });
});
