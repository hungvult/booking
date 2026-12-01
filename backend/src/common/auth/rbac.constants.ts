import { Role } from "@prisma/client";

export type Permission =
  | "service:read"
  | "service:manage"
  | "provider:read"
  | "provider:manage"
  | "schedule:read"
  | "schedule:manage"
  | "booking:create"
  | "booking:read_own"
  | "booking:cancel_own"
  | "booking:read_all"
  | "booking:process"
  | "report:read"
  | "user:manage";

const STAFF_PERMISSIONS: readonly Permission[] = [
  "service:read",
  "service:manage",
  "provider:read",
  "provider:manage",
  "schedule:read",
  "schedule:manage",
  "booking:read_all",
  "booking:process",
  "report:read",
];

export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  [Role.CUSTOMER]: [
    "service:read",
    "provider:read",
    "schedule:read",
    "booking:create",
    "booking:read_own",
    "booking:cancel_own",
  ],
  [Role.STAFF]: STAFF_PERMISSIONS,
  [Role.ADMIN]: [...STAFF_PERMISSIONS, "user:manage"],
};

/** Resolves effective RBAC permissions for a role, failing closed for unknown values. */
export function getPermissionsForRole(role: Role): readonly Permission[] {
  return ROLE_PERMISSIONS[role] ?? [];
}
