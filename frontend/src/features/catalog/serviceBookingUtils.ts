import type { BookingMode, ServiceUpcomingSchedule } from "./catalogTypes";

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export interface BookingPreviewInput {
  unitPrice: number;
  bookingMode: BookingMode;
  slot: ServiceUpcomingSchedule;
  quantity: number;
  buyoutSelected: boolean;
  nowMs?: number;
  isServiceBookable?: boolean;
}

export interface BookingPreviewSummary {
  isBookable: boolean;
  blockReason: string | null;
  isExclusive: boolean;
  canBuyout: boolean;
  quantity: number;
  maxQuantity: number;
  reservedSeats: number;
  totalPrice: number;
}

/** Returns schedules sorted ascending by `startTime`, breaking ties by `id`. */
export function sortSchedulesByStartTime(
  schedules: readonly ServiceUpcomingSchedule[],
): ServiceUpcomingSchedule[] {
  return [...schedules].sort((left, right) => {
    const leftMs = Date.parse(left.startTime);
    const rightMs = Date.parse(right.startTime);
    const leftValid = Number.isFinite(leftMs);
    const rightValid = Number.isFinite(rightMs);

    if (leftValid && rightValid && leftMs !== rightMs) {
      return leftMs - rightMs;
    }
    if (leftValid !== rightValid) {
      return leftValid ? -1 : 1;
    }
    return left.id.localeCompare(right.id);
  });
}

/** Returns true when a future slot starts less than 24 hours from `nowMs`. */
export function isWithinCancellationFeeWindow(
  startTimeIso: string,
  nowMs = Date.now(),
): boolean {
  const startMs = Date.parse(startTimeIso);
  if (!Number.isFinite(startMs) || startMs <= nowMs) {
    return false;
  }
  return startMs - nowMs < ONE_DAY_MS;
}

/** Returns true when the service, its provider, and its category are all active. */
export function isServiceAvailable(service: {
  isActive: boolean;
  provider: { isActive: boolean };
  category: { isActive: boolean };
}): boolean {
  return (
    service.isActive && service.provider.isActive && service.category.isActive
  );
}

/** Returns a concise block reason if a schedule slot cannot be booked, or `null` when selectable. */
export function getScheduleBlockReason(
  slot: ServiceUpcomingSchedule,
  bookingMode: BookingMode,
  nowMs = Date.now(),
  isServiceBookable = true,
): string | null {
  if (!isServiceBookable) {
    return "Service is currently unavailable";
  }

  if (!slot.isActive || slot.availability === "DISABLED") {
    return "Slot is disabled";
  }

  const startMs = Date.parse(slot.startTime);
  if (!Number.isFinite(startMs) || startMs <= nowMs) {
    return "Slot has already started";
  }

  if (slot.availability === "FULL" || slot.remainingSeats < 1) {
    return "No seats left";
  }

  if (bookingMode === "EXCLUSIVE_ONLY" && slot.bookedCount > 0) {
    return "Requires empty slot";
  }

  return null;
}

/** Returns whether a schedule slot is eligible for booking under the given mode and active service state. */
export function isScheduleBookable(
  slot: ServiceUpcomingSchedule,
  bookingMode: BookingMode,
  nowMs = Date.now(),
  isServiceBookable = true,
): boolean {
  return (
    getScheduleBlockReason(slot, bookingMode, nowMs, isServiceBookable) === null
  );
}

/** Returns whether an entire-slot exclusive reservation is allowed for this slot, mode, and service state. */
export function canBuyoutSchedule(
  slot: ServiceUpcomingSchedule,
  bookingMode: BookingMode,
  nowMs = Date.now(),
  isServiceBookable = true,
): boolean {
  if (!isScheduleBookable(slot, bookingMode, nowMs, isServiceBookable)) {
    return false;
  }
  if (slot.bookedCount > 0) {
    return false;
  }
  return bookingMode === "EXCLUSIVE_ONLY" || bookingMode === "BOTH";
}

function resolveEffectiveExclusivity(
  bookingMode: BookingMode,
  buyoutSelected: boolean,
  slot: ServiceUpcomingSchedule,
): boolean {
  if (bookingMode === "EXCLUSIVE_ONLY") {
    return true;
  }
  if (bookingMode === "SHARED_ONLY") {
    return false;
  }
  return buyoutSelected && slot.bookedCount === 0;
}

/** Returns the maximum selectable seats or party size for the active slot and mode. */
export function getMaxQuantityForSlot(
  slot: ServiceUpcomingSchedule,
  bookingMode: BookingMode,
  buyoutSelected: boolean,
): number {
  if (resolveEffectiveExclusivity(bookingMode, buyoutSelected, slot)) {
    return Math.max(1, slot.capacity);
  }
  return Math.max(0, slot.remainingSeats);
}

/** Clamps a user-entered quantity to the inclusive range `1..maxQuantity`. */
export function clampBookingQuantity(
  quantity: number,
  maxQuantity: number,
): number {
  if (maxQuantity < 1 || !Number.isFinite(quantity)) {
    return 1;
  }
  return Math.min(maxQuantity, Math.max(1, Math.trunc(quantity)));
}

/** Computes reserved seats and VND total using slot capacity for `BOTH` buyout and flat price for `EXCLUSIVE_ONLY`. */
export function calculateBookingPreview({
  unitPrice,
  bookingMode,
  slot,
  quantity,
  buyoutSelected,
  nowMs = Date.now(),
  isServiceBookable = true,
}: BookingPreviewInput): BookingPreviewSummary {
  const blockReason = getScheduleBlockReason(
    slot,
    bookingMode,
    nowMs,
    isServiceBookable,
  );
  const isBookable = blockReason === null;
  const isExclusive = resolveEffectiveExclusivity(
    bookingMode,
    buyoutSelected,
    slot,
  );
  const canBuyout = canBuyoutSchedule(
    slot,
    bookingMode,
    nowMs,
    isServiceBookable,
  );
  const maxQuantity = getMaxQuantityForSlot(slot, bookingMode, buyoutSelected);
  const safeQuantity = clampBookingQuantity(quantity, maxQuantity);
  const reservedSeats = isExclusive ? slot.capacity : safeQuantity;

  let totalPrice = unitPrice * safeQuantity;
  if (bookingMode === "EXCLUSIVE_ONLY") {
    totalPrice = unitPrice;
  } else if (bookingMode === "BOTH" && isExclusive) {
    totalPrice = unitPrice * slot.capacity;
  }

  return {
    isBookable,
    blockReason,
    isExclusive,
    canBuyout,
    quantity: safeQuantity,
    maxQuantity,
    reservedSeats,
    totalPrice,
  };
}
