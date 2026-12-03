import { apiClient } from "../../api/client";
import type {
  AuthResponse,
  AuthUser,
  LoginPayload,
  RegisterPayload,
} from "./authTypes";

export async function loginRequest(
  payload: LoginPayload,
): Promise<AuthResponse> {
  const response = await apiClient.post<AuthResponse>("/auth/login", payload);
  return response.data;
}

export async function registerRequest(
  payload: RegisterPayload,
): Promise<AuthResponse> {
  const response = await apiClient.post<AuthResponse>(
    "/auth/register",
    payload,
  );
  return response.data;
}

export async function logoutRequest(
  accessTokenOverride?: string | null,
): Promise<void> {
  await apiClient.post("/auth/logout", undefined, {
    headers: accessTokenOverride
      ? { Authorization: `Bearer ${accessTokenOverride}` }
      : undefined,
  });
}

export async function fetchMeRequest(): Promise<AuthUser> {
  const response = await apiClient.get<AuthUser>("/auth/me");
  return response.data;
}
