import type { CreateBookingRequest } from "../bookings/bookingTypes";
import type {
  BookingMode,
  ServiceUnitRef,
  ServiceUpcomingSchedule,
} from "./catalogTypes";

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_BATCH_SLOTS = 20;

export const DAY_PERIODS = ["MORNING", "AFTERNOON", "EVENING"] as const;
export type DayPeriod = (typeof DAY_PERIODS)[number];

const weekdayShortFormatter = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
});

const monthDayFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});

export interface LocalWeekDay {
  dayKey: string;
  label: string;
  shortDate: string;
  startIso: string;
  endIso: string;
}

export interface UnitPeriodMatrixRow {
  unit: ServiceUnitRef;
  periods: Record<DayPeriod, ServiceUpcomingSchedule[]>;
}

export interface BatchSelectionItem {
  scheduleId: string;
  quantity: number;
  buyoutSelected: boolean;
}

export interface ResolvedBatchItem {
  item: BatchSelectionItem;
  slot: ServiceUpcomingSchedule;
  preview: BookingPreviewSummary;
  within24h: boolean;
}

export interface BatchSummary {
  resolvedItems: ResolvedBatchItem[];
  totalAmount: number;
  totalReservedSeats: number;
  within24hCount: number;
  hasInvalidItems: boolean;
  requestItems: CreateBookingRequest[];
}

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

function padTwo(value: number): string {
  return String(value).padStart(2, "0");
}

/** Returns `YYYY-MM-DD` in the client's local timezone, or `""` for invalid dates. */
export function getLocalDayKey(isoOrDate: Date | string): string {
  const date = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return `${date.getFullYear()}-${padTwo(date.getMonth() + 1)}-${padTwo(date.getDate())}`;
}

/** Builds 7 consecutive local calendar days starting at `today + weekOffset * 7` days. */
export function buildLocalWeekDays(
  weekOffset: number,
  nowMs = Date.now(),
): LocalWeekDay[] {
  const anchor = new Date(nowMs);
  const baseYear = anchor.getFullYear();
  const baseMonth = anchor.getMonth();
  const baseDate = anchor.getDate() + weekOffset * 7;

  const days: LocalWeekDay[] = [];
  for (let offset = 0; offset < 7; offset += 1) {
    const start = new Date(baseYear, baseMonth, baseDate + offset, 0, 0, 0, 0);
    const end = new Date(
      baseYear,
      baseMonth,
      baseDate + offset,
      23,
      59,
      59,
      999,
    );
    days.push({
      dayKey: getLocalDayKey(start),
      label:
        weekOffset === 0 && offset === 0
          ? "Today"
          : weekdayShortFormatter.format(start),
      shortDate: monthDayFormatter.format(start),
      startIso: start.toISOString(),
      endIso: end.toISOString(),
    });
  }
  return days;
}

/** Classifies a timestamp into Morning (<12:00), Afternoon (12:00-17:59), or Evening (>=18:00) local time. */
export function getLocalDayPeriod(startTimeIso: string): DayPeriod {
  const date = new Date(startTimeIso);
  if (Number.isNaN(date.getTime())) {
    return "MORNING";
  }
  const hour = date.getHours();
  if (hour < 12) {
    return "MORNING";
  }
  if (hour < 18) {
    return "AFTERNOON";
  }
  return "EVENING";
}

/** Groups a single day's slots into ServiceUnit rows x 3 local day periods in chronological order. */
export function groupDaySlotsByUnitAndPeriod(
  units: readonly ServiceUnitRef[],
  daySlots: readonly ServiceUpcomingSchedule[],
): UnitPeriodMatrixRow[] {
  const sorted = sortSchedulesByStartTime(daySlots);
  const rowsByUnitId = new Map<string, UnitPeriodMatrixRow>();

  for (const unit of units) {
    rowsByUnitId.set(unit.id, {
      unit,
      periods: {
        MORNING: [],
        AFTERNOON: [],
        EVENING: [],
      },
    });
  }

  for (const slot of sorted) {
    let row = rowsByUnitId.get(slot.serviceUnitId);
    if (!row) {
      row = {
        unit: {
          id: slot.serviceUnitId,
          name: "Unit",
          isActive: true,
        },
        periods: {
          MORNING: [],
          AFTERNOON: [],
          EVENING: [],
        },
      };
      rowsByUnitId.set(slot.serviceUnitId, row);
    }
    row.periods[getLocalDayPeriod(slot.startTime)].push(slot);
  }

  return Array.from(rowsByUnitId.values());
}

/** Builds the initial selection state when adding a slot to the batch tray. */
export function buildInitialBatchSelectionItem(
  slot: ServiceUpcomingSchedule,
  bookingMode: BookingMode,
): BatchSelectionItem {
  return {
    scheduleId: slot.id,
    quantity: 1,
    buyoutSelected: bookingMode === "EXCLUSIVE_ONLY",
  };
}

/** Updates a selected batch item and clamps its quantity against slot capacity/remaining seats. */
export function updateBatchItem(
  items: readonly BatchSelectionItem[],
  scheduleId: string,
  patch: Partial<Pick<BatchSelectionItem, "quantity" | "buyoutSelected">>,
  slotMap: ReadonlyMap<string, ServiceUpcomingSchedule>,
  bookingMode: BookingMode,
): BatchSelectionItem[] {
  const slot = slotMap.get(scheduleId);
  return items.map((item) => {
    if (item.scheduleId !== scheduleId) {
      return item;
    }
    const nextBuyout = patch.buyoutSelected ?? item.buyoutSelected;
    const rawQty = patch.quantity ?? item.quantity;
    if (!slot) {
      return {
        ...item,
        buyoutSelected: nextBuyout,
        quantity: Math.max(1, Math.trunc(rawQty || 1)),
      };
    }
    const effectiveBuyout =
      bookingMode === "EXCLUSIVE_ONLY"
        ? true
        : bookingMode === "BOTH"
          ? nextBuyout && slot.bookedCount === 0
          : false;
    const maxQty = getMaxQuantityForSlot(slot, bookingMode, effectiveBuyout);
    return {
      ...item,
      buyoutSelected: effectiveBuyout,
      quantity: clampBookingQuantity(rawQty, maxQty),
    };
  });
}

/** Prunes unavailable/missing slots and clamps remaining items after availability refreshes. */
export function pruneAndClampBatchItems(
  items: readonly BatchSelectionItem[],
  slotMap: ReadonlyMap<string, ServiceUpcomingSchedule>,
  bookingMode: BookingMode,
  nowMs = Date.now(),
  isServiceBookable = true,
): BatchSelectionItem[] {
  const next: BatchSelectionItem[] = [];
  for (const item of items) {
    const slot = slotMap.get(item.scheduleId);
    if (
      !slot ||
      !isScheduleBookable(slot, bookingMode, nowMs, isServiceBookable)
    ) {
      continue;
    }
    const effectiveBuyout =
      bookingMode === "EXCLUSIVE_ONLY"
        ? true
        : bookingMode === "BOTH"
          ? item.buyoutSelected && slot.bookedCount === 0
          : false;
    const maxQty = getMaxQuantityForSlot(slot, bookingMode, effectiveBuyout);
    next.push({
      scheduleId: item.scheduleId,
      buyoutSelected: effectiveBuyout,
      quantity: clampBookingQuantity(item.quantity, maxQty),
    });
  }
  return next;
}

/** Computes aggregated batch totals, per-slot previews, and 24-hour fee window counts. */
export function computeBatchSummary({
  items,
  slotMap,
  unitPrice,
  bookingMode,
  nowMs = Date.now(),
  isServiceBookable = true,
}: {
  items: readonly BatchSelectionItem[];
  slotMap: ReadonlyMap<string, ServiceUpcomingSchedule>;
  unitPrice: number;
  bookingMode: BookingMode;
  nowMs?: number;
  isServiceBookable?: boolean;
}): BatchSummary {
  const resolvedItems: ResolvedBatchItem[] = [];
  let totalAmount = 0;
  let totalReservedSeats = 0;
  let within24hCount = 0;
  let hasInvalidItems = false;
  const requestItems: CreateBookingRequest[] = [];

  for (const item of items) {
    const slot = slotMap.get(item.scheduleId);
    if (!slot) {
      hasInvalidItems = true;
      continue;
    }
    const preview = calculateBookingPreview({
      unitPrice,
      bookingMode,
      slot,
      quantity: item.quantity,
      buyoutSelected: item.buyoutSelected,
      nowMs,
      isServiceBookable,
    });
    if (!preview.isBookable) {
      hasInvalidItems = true;
    }
    const within24h = isWithinCancellationFeeWindow(slot.startTime, nowMs);
    if (within24h) {
      within24hCount += 1;
    }
    totalAmount += preview.totalPrice;
    totalReservedSeats += preview.reservedSeats;
    resolvedItems.push({
      item,
      slot,
      preview,
      within24h,
    });
    requestItems.push({
      scheduleId: slot.id,
      quantity: preview.quantity,
      isExclusive: preview.isExclusive,
    });
  }

  return {
    resolvedItems,
    totalAmount,
    totalReservedSeats,
    within24hCount,
    hasInvalidItems,
    requestItems,
  };
}
