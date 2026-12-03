const vndIntegerFormatter = new Intl.NumberFormat("vi-VN", {
  maximumFractionDigits: 0,
});

const ROLE_LABELS: Readonly<Record<string, string>> = {
  CUSTOMER: "Customer",
  STAFF: "Staff",
  ADMIN: "Admin",
};

function capitalizeWord(word: string): string {
  if (!word) return "";
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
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
