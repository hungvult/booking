import type { Permission } from "../features/auth/authTypes";

export interface WorkspaceNavItem {
  id: "customer" | "staff" | "admin";
  section: string;
  label: string;
  to: "/customer" | "/staff" | "/admin";
  requiredPermissions: readonly Permission[];
}

export const WORKSPACE_NAV_ITEMS: readonly WorkspaceNavItem[] = [
  {
    id: "customer",
    section: "Self service",
    label: "Customer workspace",
    to: "/customer",
    requiredPermissions: ["booking:read_own"],
  },
  {
    id: "staff",
    section: "Operations",
    label: "Operations workspace",
    to: "/staff",
    requiredPermissions: ["booking:read_all"],
  },
  {
    id: "admin",
    section: "Governance",
    label: "Admin governance",
    to: "/admin",
    requiredPermissions: ["user:manage"],
  },
];

export function getWorkspacePageTitle(pathname: string): string {
  const matched = WORKSPACE_NAV_ITEMS.find(
    (item) => pathname === item.to || pathname.startsWith(`${item.to}/`),
  );
  if (matched) {
    return matched.label;
  }
  if (pathname === "/dashboard") {
    return "Workspace";
  }
  return "Protected workspace";
}
