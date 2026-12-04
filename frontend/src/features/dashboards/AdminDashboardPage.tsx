import { RoleDashboardShell } from "./RoleDashboardShell";
import type { DashboardModuleCard } from "./RoleDashboardShell";

const ADMIN_MODULES: readonly DashboardModuleCard[] = [
  {
    title: "User governance API",
    statusLabel: "Live Wave 3 API",
    tone: "live",
    description:
      "Backend endpoints enforce last-admin protection, role assignment, and immediate refresh session revocation on deactivation.",
    endpointOrScope:
      "GET /api/v1/users, PATCH /users/:id/role, PATCH /users/:id/status",
  },
  {
    title: "User management console table",
    statusLabel: "Pending next UI slice",
    tone: "pending",
    description:
      "Interactive role filters, pagination, and status controls bind to the live /api/v1/users endpoints.",
    endpointOrScope: "Scope: user:manage",
  },
  {
    title: "Operations desk inheritance",
    statusLabel: "Accessible now",
    tone: "live",
    description:
      "Administrator accounts retain all 9 Staff permissions and can inspect /staff directly from the sidebar.",
    endpointOrScope: "Route: /staff",
  },
];

const ADMIN_POLICY_ITEMS = [
  "Self-deactivation is blocked on PATCH /api/v1/users/:id/status.",
  "Demoting or deactivating the last active ADMIN account returns HTTP 409 conflict.",
  "Deactivating an account revokes active refresh tokens and invalidates protected sessions.",
];

export function AdminDashboardPage() {
  return (
    <RoleDashboardShell
      title="Admin governance"
      subtitle="System governance console combining user administration permissions with full operational oversight."
      moduleCards={ADMIN_MODULES}
      policySummaryTitle="Governance and RBAC invariants"
      policySummaryItems={ADMIN_POLICY_ITEMS}
    />
  );
}
