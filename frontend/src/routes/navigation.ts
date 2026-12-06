import type { Permission } from "../features/auth/authTypes";

export interface WorkspaceNavItem {
  id:
    | "customer"
    | "customer-bookings"
    | "staff"
    | "staff-catalog"
    | "staff-schedules"
    | "staff-bookings"
    | "staff-reports"
    | "admin"
    | "admin-users";
  section: string;
  label: string;
  to:
    | "/customer"
    | "/customer/bookings"
    | "/staff"
    | "/staff/catalog"
    | "/staff/schedules"
    | "/staff/bookings"
    | "/staff/reports"
    | "/admin"
    | "/admin/users";
  end?: boolean;
  requiredPermissions?: readonly Permission[];
  requiredAnyPermissions?: readonly Permission[];
}

export const WORKSPACE_NAV_ITEMS: readonly WorkspaceNavItem[] = [
  {
    id: "customer",
    section: "Self service",
    label: "Customer workspace",
    to: "/customer",
    end: true,
    requiredPermissions: ["booking:read_own"],
  },
  {
    id: "customer-bookings",
    section: "Self service",
    label: "My bookings",
    to: "/customer/bookings",
    requiredPermissions: ["booking:read_own"],
  },
  {
    id: "staff",
    section: "Operations",
    label: "Operations workspace",
    to: "/staff",
    end: true,
    requiredPermissions: ["booking:read_all"],
  },
  {
    id: "staff-catalog",
    section: "Operations",
    label: "Catalog",
    to: "/staff/catalog",
    requiredAnyPermissions: ["service:manage", "provider:manage"],
  },
  {
    id: "staff-schedules",
    section: "Operations",
    label: "Schedules",
    to: "/staff/schedules",
    requiredPermissions: ["schedule:manage"],
  },
  {
    id: "staff-bookings",
    section: "Operations",
    label: "Bookings",
    to: "/staff/bookings",
    requiredPermissions: ["booking:read_all"],
  },
  {
    id: "staff-reports",
    section: "Operations",
    label: "Reports",
    to: "/staff/reports",
    requiredPermissions: ["report:read"],
  },
  {
    id: "admin",
    section: "Governance",
    label: "Admin governance",
    to: "/admin",
    end: true,
    requiredPermissions: ["user:manage"],
  },
  {
    id: "admin-users",
    section: "Governance",
    label: "User accounts",
    to: "/admin/users",
    requiredPermissions: ["user:manage"],
  },
];

export function getWorkspacePageTitle(pathname: string): string {
  const matched = WORKSPACE_NAV_ITEMS.find((item) =>
    item.end
      ? pathname === item.to
      : pathname === item.to || pathname.startsWith(`${item.to}/`),
  );
  if (matched) {
    return matched.label;
  }
  if (pathname === "/dashboard") {
    return "Workspace";
  }
  return "Protected workspace";
}
