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
    title: "User accounts",
    description: "Update team roles and deactivate accounts when needed.",
    tone: "pending",
    statusLabel: "Coming soon",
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
