export type ScheduleAvailability = "OPEN" | "FULL" | "DISABLED";

/** Computes derived slot availability state without duplicating capacity thresholds across modules. */
export function computeScheduleAvailability(
  isActive: boolean,
  capacity: number,
  bookedCount: number,
): ScheduleAvailability {
  if (!isActive) {
    return "DISABLED";
  }
  if (bookedCount >= capacity) {
    return "FULL";
  }
  return "OPEN";
}

/** Computes remaining bookable seats for a schedule slot, clamped at zero. */
export function computeRemainingSeats(
  capacity: number,
  bookedCount: number,
): number {
  return Math.max(0, capacity - bookedCount);
}
