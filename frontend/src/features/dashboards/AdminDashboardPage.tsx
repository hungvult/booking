import { RoleDashboardShell } from "./RoleDashboardShell";
import type { DashboardActionCard } from "./RoleDashboardShell";

const ADMIN_CARDS: readonly DashboardActionCard[] = [
  {
    title: "Operations workspace",
    description: "Manage services, schedules, and customer bookings.",
    tone: "live",
    statusLabel: "Available",
    to: "/staff",
    actionLabel: "Open operations",
  },
  {
    title: "Catalog",
    description: "Add or update categories, providers, and service listings.",
    tone: "live",
    statusLabel: "Available",
    to: "/staff/catalog",
    actionLabel: "Open catalog",
  },
  {
    title: "Schedules",
    description: "Open time windows and update seat capacity.",
    tone: "live",
    statusLabel: "Available",
    to: "/staff/schedules",
    actionLabel: "Open schedules",
  },
  {
    title: "User accounts",
    description: "Update team roles and deactivate accounts when needed.",
    tone: "live",
    statusLabel: "Available",
    to: "/admin/users",
    actionLabel: "Manage users",
  },
  {
    title: "Storefront overview",
    description: "View the public catalog page as visitors see it.",
    tone: "live",
    statusLabel: "Available",
    to: "/",
    actionLabel: "Open storefront",
  },
];

const ADMIN_NOTES = [
  "At least one active admin account is always kept.",
  "Deactivated accounts lose access right away.",
  "Admins have full access to operations tools.",
];

export function AdminDashboardPage() {
  return (
    <RoleDashboardShell
      title="Admin governance"
      subtitle="Manage team access and oversee daily operations."
      actionCards={ADMIN_CARDS}
      notesTitle="Account safeguards"
      notesItems={ADMIN_NOTES}
    />
  );
}
