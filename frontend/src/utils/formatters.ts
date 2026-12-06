const vndIntegerFormatter = new Intl.NumberFormat("vi-VN", {
  maximumFractionDigits: 0,
});

const dateTimeFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const dateOnlyFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

const timeOnlyFormatter = new Intl.DateTimeFormat("en-US", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const ROLE_LABELS: Readonly<Record<string, string>> = {
  CUSTOMER: "Customer",
  STAFF: "Staff",
  ADMIN: "Admin",
};

const BOOKING_MODE_LABELS: Readonly<Record<string, string>> = {
  SHARED_ONLY: "Shared only",
  EXCLUSIVE_ONLY: "Exclusive only",
  BOTH: "Shared or exclusive",
};

const STATUS_LABELS: Readonly<Record<string, string>> = {
  OPEN: "Open",
  FULL: "Full",
  DISABLED: "Disabled",
  ACTIVE: "Active",
  INACTIVE: "Inactive",
  PENDING: "Pending",
  CONFIRMED: "Confirmed",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
  COMPLETED: "Completed",
};

function capitalizeWord(word: string): string {
  if (!word) return "";
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

function isSameLocalCalendarDay(left: Date, right: Date): boolean {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
}

/** Formats integer VND amounts cleanly as `<digits> ₫` (for example, `150.000 ₫`). */
export function formatVnd(amount: number): string {
  if (!Number.isFinite(amount)) {
    return "0 ₫";
  }

  const normalized = Math.trunc(amount);
  const safeValue = normalized === 0 ? 0 : normalized;
  return `${vndIntegerFormatter.format(safeValue)} ₫`;
}

/** Maps an RBAC role string into clean English display copy. */
export function formatRoleLabel(role: string): string {
  return ROLE_LABELS[role] ?? capitalizeWord(role);
}

/** Maps a BookingMode enum value into clean English display copy. */
export function formatBookingModeLabel(mode: string): string {
  if (BOOKING_MODE_LABELS[mode]) {
    return BOOKING_MODE_LABELS[mode];
  }
  const normalized = mode.replaceAll("_", " ").trim();
  return capitalizeWord(normalized);
}

/** Maps a lifecycle, availability, or booking-mode status string into clean English display copy. */
export function formatStatusLabel(status: string): string {
  const normalized = status.trim();
  if (!normalized) {
    return "";
  }
  if (STATUS_LABELS[normalized]) {
    return STATUS_LABELS[normalized];
  }
  if (BOOKING_MODE_LABELS[normalized]) {
    return BOOKING_MODE_LABELS[normalized];
  }
  return capitalizeWord(normalized.replaceAll("_", " "));
}

/** Formats an ISO-8601 timestamp into concise English date and 24-hour time. */
export function formatDateTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return "Invalid date";
  }
  return dateTimeFormatter.format(parsed);
}

/** Formats a start/end ISO timestamp pair into a concise English slot window. */
export function formatTimeWindow(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return "Invalid time window";
  }

  if (isSameLocalCalendarDay(start, end)) {
    return `${dateOnlyFormatter.format(start)}, ${timeOnlyFormatter.format(start)}–${timeOnlyFormatter.format(end)}`;
  }

  return `${dateTimeFormatter.format(start)}–${dateTimeFormatter.format(end)}`;
}

/** Derives a lowercase ASCII kebab slug from a category display name. */
export function slugifyCategoryName(name: string): string {
  return name
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Converts backend `resource:action` permission strings into readable English labels. */
export function formatPermissionLabel(permission: string): string {
  const [resource = "", action = ""] = permission.split(":");
  const resourceLabel = capitalizeWord(resource.replaceAll("_", " "));
  const actionLabel = capitalizeWord(action.replaceAll("_", " "));
  if (!actionLabel) {
    return resourceLabel;
  }
  return `${resourceLabel}: ${actionLabel}`;
}
