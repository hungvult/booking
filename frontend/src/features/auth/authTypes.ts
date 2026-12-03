export const AUTH_ROLES = ["CUSTOMER", "STAFF", "ADMIN"] as const;
export type AuthRole = (typeof AUTH_ROLES)[number];

export const PERMISSIONS = [
  "service:read",
  "service:manage",
  "provider:read",
  "provider:manage",
  "schedule:read",
  "schedule:manage",
  "booking:create",
  "booking:read_own",
  "booking:cancel_own",
  "booking:read_all",
  "booking:process",
  "report:read",
  "user:manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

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

export const ROLE_PERMISSIONS: Readonly<
  Record<AuthRole, readonly Permission[]>
> = {
  CUSTOMER: [
    "service:read",
    "provider:read",
    "schedule:read",
    "booking:create",
    "booking:read_own",
    "booking:cancel_own",
  ],
  STAFF: STAFF_PERMISSIONS,
  ADMIN: [...STAFF_PERMISSIONS, "user:manage"],
};

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: AuthRole;
  permissions: readonly Permission[];
}

export interface AuthResponse {
  user: AuthUser;
  accessToken: string;
}

export interface RefreshResponse {
  accessToken: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  fullName: string;
}

export type SessionStatus =
  "idle" | "checking" | "authenticated" | "unauthenticated";
