import type {
  BookingMode,
  ScheduleAvailability,
} from "../features/catalog/catalogTypes";
import { formatStatusLabel } from "../utils/formatters";

export type LifecycleStatus = "ACTIVE" | "INACTIVE";

export type BookingLifecycleStatus =
  "PENDING" | "CONFIRMED" | "REJECTED" | "CANCELLED" | "COMPLETED";

export type StatusBadgeValue =
  ScheduleAvailability | LifecycleStatus | BookingLifecycleStatus | BookingMode;

interface StatusBadgeProps {
  status: StatusBadgeValue;
  className?: string;
}

const STATUS_TONE_CLASSES: Readonly<Record<StatusBadgeValue, string>> = {
  OPEN: "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]",
  ACTIVE:
    "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]",
  CONFIRMED:
    "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]",
  EXCLUSIVE_ONLY:
    "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]",
  PENDING:
    "border-[var(--ochre-border)] bg-[var(--ochre-soft)] text-[var(--ochre)]",
  REJECTED:
    "border-[var(--brick-border)] bg-[var(--brick-soft)] text-[var(--brick)]",
  DISABLED:
    "border-[var(--brick-border)] bg-[var(--brick-soft)] text-[var(--brick)]",
  COMPLETED:
    "border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--ink-primary)]",
  SHARED_ONLY:
    "border-[var(--border-rule)] bg-[var(--bg-subtle)] text-[var(--ink-primary)]",
  BOTH: "border-[var(--border-strong)] bg-[var(--bg-ground)] text-[var(--ink-primary)]",
  FULL: "border-[var(--border-rule)] bg-[var(--bg-subtle)] text-[var(--ink-muted)]",
  INACTIVE:
    "border-[var(--border-rule)] bg-[var(--bg-subtle)] text-[var(--ink-muted)]",
  CANCELLED:
    "border-[var(--border-rule)] bg-[var(--bg-subtle)] text-[var(--ink-muted)]",
};

/** Compact 9999px status and booking-mode pill using Booking Architectural Daylight palette tokens. */
export function StatusBadge({ status, className }: StatusBadgeProps) {
  const toneClass = STATUS_TONE_CLASSES[status];
  const label = formatStatusLabel(status);

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-[12px] font-medium leading-[1.3] ${toneClass} ${className ?? ""}`.trim()}
    >
      {label}
    </span>
  );
}
