import { apiClient } from "../../api/client";
import type { AuthRole } from "../auth/authTypes";
import { cleanQueryParams } from "../catalog/catalogApi";
import type { PaginatedResponse } from "../catalog/catalogTypes";

export interface UserAccount {
  id: string;
  email: string;
  fullName: string;
  role: AuthRole;
  isActive: boolean;
}

export interface UserSummary extends UserAccount {
  createdAt: string;
  updatedAt: string;
}

export interface ListUsersQuery {
  role?: AuthRole;
  isActive?: boolean;
  page?: number;
  limit?: number;
}

/** Lists user accounts with whitelisted role/status filters and bounded pagination (`GET /users`). */
export async function listUsers(
  query?: ListUsersQuery,
): Promise<PaginatedResponse<UserSummary>> {
  const whitelisted: ListUsersQuery | undefined = query
    ? {
        role: query.role,
        isActive: query.isActive,
        page: query.page,
        limit: query.limit,
      }
    : undefined;

  const response = await apiClient.get<PaginatedResponse<UserSummary>>(
    "/users",
    { params: cleanQueryParams(whitelisted) },
  );
  return response.data;
}

/** Updates a user's RBAC role (`PATCH /users/:id/role`). */
export async function updateUserRole(
  id: string,
  role: AuthRole,
): Promise<UserAccount> {
  const response = await apiClient.patch<UserAccount>(
    `/users/${encodeURIComponent(id)}/role`,
    { role },
  );
  return response.data;
}

/** Activates or deactivates a user account (`PATCH /users/:id/status`). */
export async function updateUserStatus(
  id: string,
  isActive: boolean,
): Promise<UserAccount> {
  const response = await apiClient.patch<UserAccount>(
    `/users/${encodeURIComponent(id)}/status`,
    { isActive },
  );
  return response.data;
}
