import { RoleDashboardShell } from "./RoleDashboardShell";
import type { DashboardModuleCard } from "./RoleDashboardShell";

const STAFF_MODULES: readonly DashboardModuleCard[] = [
  {
    title: "Catalog and schedule authoring",
    statusLabel: "Pending Wave 4",
    tone: "pending",
    description:
      "Configure services, providers, booking modes, and open reservation time windows.",
    endpointOrScope: "Scope: service:manage, provider:manage, schedule:manage",
  },
  {
    title: "Reservation queue processing",
    statusLabel: "Pending Wave 5",
    tone: "pending",
    description:
      "Review pending bookings and transition appointments through CONFIRMED, REJECTED, or CANCELLED.",
    endpointOrScope: "Scope: booking:read_all, booking:process",
  },
  {
    title: "Monthly operational reports",
    statusLabel: "Pending Wave 5",
    tone: "pending",
    description:
      "Inspect reservation volume grouped by lifecycle status and calendar month.",
    endpointOrScope: "Scope: report:read",
  },
];

const STAFF_POLICY_ITEMS = [
  "Operations workspace admits users holding booking:read_all (STAFF and ADMIN accounts).",
  "Shared capacity slots decrement atomically against concurrent booking requests.",
  "Exclusive bookings reserve the full capacity of their target schedule slot; overlapping schedules under the same service remain allowed.",
];

export function StaffDashboardPage() {
  return (
    <RoleDashboardShell
      title="Operations workspace"
      subtitle="Staff and admin coordination desk for service catalog setup, slot capacity management, and booking lifecycle processing."
      moduleCards={STAFF_MODULES}
      policySummaryTitle="Operational guardrails"
      policySummaryItems={STAFF_POLICY_ITEMS}
    />
  );
}
