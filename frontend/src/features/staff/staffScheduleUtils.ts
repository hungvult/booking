import { toExplicitIsoString } from "../catalog/catalogApi";
import type {
  ScheduleSummary,
  UpdateSchedulePayload,
} from "../catalog/catalogTypes";
import { MAX_SERVICE_CAPACITY } from "./catalogFormUtils";

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;

function padTwo(value: number): string {
  return String(value).padStart(2, "0");
}

/** Formats an epoch timestamp or ISO string into `<input type="datetime-local">` value (`YYYY-MM-DDTHH:mm`). */
export function toDateTimeLocalInput(isoOrMs: string | number): string {
  const date =
    typeof isoOrMs === "number" ? new Date(isoOrMs) : new Date(isoOrMs);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const year = date.getFullYear();
  const month = padTwo(date.getMonth() + 1);
  const day = padTwo(date.getDate());
  const hours = padTwo(date.getHours());
  const minutes = padTwo(date.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

/** Parses a `<input type="datetime-local">` string into epoch milliseconds, or `null` when invalid. */
export function parseDateTimeLocalToMs(localValue: string): number | null {
  const trimmed = localValue.trim();
  if (!trimmed) {
    return null;
  }
  const ms = Date.parse(trimmed);
  if (Number.isNaN(ms)) {
    return null;
  }
  return ms;
}

/** Computes a whole-hour epoch timestamp `offsetHours` ahead for create-slot defaults. */
export function nextUpcomingWholeHourMs(
  referenceNowMs = Date.now(),
  offsetHours = 24,
): number {
  const date = new Date(referenceNowMs);
  date.setMinutes(0, 0, 0);
  return date.getTime() + offsetHours * HOUR_MS;
}

/** Computes default ISO end timestamp from a local start input and service duration in minutes. */
export function computeDefaultEndIso(
  startLocal: string,
  durationMinutes: number,
): string | null {
  const startMs = parseDateTimeLocalToMs(startLocal);
  if (
    startMs === null ||
    !Number.isFinite(durationMinutes) ||
    durationMinutes < 1
  ) {
    return null;
  }
  return new Date(startMs + durationMinutes * MINUTE_MS).toISOString();
}

export interface ScheduleEditDraft {
  startLocal: string;
  endLocal: string;
  capacityInput: string;
}

/**
 * Validates and builds a minimal `UpdateSchedulePayload`, omitting `serviceId`
 * and omitting unchanged or locked `startTime` / `endTime` fields.
 */
export function buildScheduleUpdatePayload(
  slot: ScheduleSummary,
  draft: ScheduleEditDraft,
): { payload: UpdateSchedulePayload } | { error: string } {
  const payload: UpdateSchedulePayload = {};
  const isTimeLocked = slot.bookedCount > 0;

  if (!isTimeLocked) {
    const initialStartLocal = toDateTimeLocalInput(slot.startTime);
    const initialEndLocal = toDateTimeLocalInput(slot.endTime);
    const nextStartTrimmed = draft.startLocal.trim();
    const nextEndTrimmed = draft.endLocal.trim();

    const startMs = parseDateTimeLocalToMs(nextStartTrimmed);
    const endMs = parseDateTimeLocalToMs(nextEndTrimmed);
    if (startMs === null || endMs === null || endMs <= startMs) {
      return { error: "End time must be after start time." };
    }

    if (nextStartTrimmed !== initialStartLocal) {
      payload.startTime = toExplicitIsoString(nextStartTrimmed);
    }
    if (nextEndTrimmed !== initialEndLocal) {
      payload.endTime = toExplicitIsoString(nextEndTrimmed);
    }
  }

  const trimmedCapacity = draft.capacityInput.trim();
  const capacity = trimmedCapacity ? Number(trimmedCapacity) : Number.NaN;
  const minCapacity = Math.max(1, slot.bookedCount);

  if (
    !Number.isSafeInteger(capacity) ||
    capacity < minCapacity ||
    capacity > MAX_SERVICE_CAPACITY
  ) {
    if (
      slot.bookedCount > 0 &&
      Number.isSafeInteger(capacity) &&
      capacity < slot.bookedCount
    ) {
      return {
        error: `Capacity cannot be below ${slot.bookedCount} booked seats.`,
      };
    }
    return {
      error: `Capacity must be a whole number from ${minCapacity} to ${MAX_SERVICE_CAPACITY.toLocaleString("en-US")}.`,
    };
  }

  payload.capacity = capacity;
  return { payload };
}
