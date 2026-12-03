import { formatVnd } from "../../utils/formatters";
import { RoleDashboardShell } from "./RoleDashboardShell";
import type { DashboardModuleCard } from "./RoleDashboardShell";

const CUSTOMER_MODULES: readonly DashboardModuleCard[] = [
  {
    title: "Session and token recovery",
    statusLabel: "Live Wave 3",
    tone: "live",
    description:
      "In-memory JWT access tokens refresh automatically using HTTP-only session cookies.",
    endpointOrScope: "GET /api/v1/auth/me",
  },
  {
    title: "Service catalog and availability",
    statusLabel: "Pending Wave 4",
    tone: "pending",
    description:
      "Search shared and exclusive services, inspect provider slots, and submit fixed reservations.",
    endpointOrScope: "Scope: service:read, schedule:read, booking:create",
  },
  {
    title: "Personal booking history",
    statusLabel: "Pending Wave 5",
    tone: "pending",
    description:
      "Review confirmation status and cancel upcoming bookings under VND fee policy.",
    endpointOrScope: "Scope: booking:read_own, booking:cancel_own",
  },
];

const CUSTOMER_POLICY_ITEMS = [
  `Cancelling a PENDING booking carries a ${formatVnd(0)} fee (0%).`,
  `Cancelling a CONFIRMED booking at least 24 hours before slot start carries a ${formatVnd(0)} fee (0%).`,
  `Cancelling a CONFIRMED booking inside 24 hours incurs a 50% fee (${formatVnd(75000)} on a ${formatVnd(150000)} booking).`,
];

export function CustomerDashboardPage() {
  return (
    <RoleDashboardShell
      title="Customer workspace"
      subtitle="Authenticated self-service overview showing active customer permissions and forthcoming reservation modules."
      moduleCards={CUSTOMER_MODULES}
      policySummaryTitle="VND reservation and cancellation rules"
      policySummaryItems={CUSTOMER_POLICY_ITEMS}
    />
  );
}
