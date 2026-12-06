import { RoleDashboardShell } from "./RoleDashboardShell";
import type { DashboardActionCard } from "./RoleDashboardShell";

const STAFF_CARDS: readonly DashboardActionCard[] = [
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
    title: "Booking queue",
    description: "Confirm, complete, or cancel customer reservations.",
    tone: "live",
    statusLabel: "Available",
    to: "/staff/bookings",
    actionLabel: "Open bookings",
  },
  {
    title: "Reports",
    description: "Track booking totals, status counts, and net revenue.",
    tone: "live",
    statusLabel: "Available",
    to: "/staff/reports",
    actionLabel: "Open reports",
  },
];

const STAFF_NOTES = [
  "Shared sessions reserve seats up to slot capacity.",
  "Private bookings reserve the full capacity of a slot.",
  "Multiple sessions for the same service can overlap.",
];

export function StaffDashboardPage() {
  return (
    <RoleDashboardShell
      title="Operations workspace"
      subtitle="Manage services, schedules, and daily reservations."
      actionCards={STAFF_CARDS}
      notesTitle="Scheduling basics"
      notesItems={STAFF_NOTES}
    />
  );
}
