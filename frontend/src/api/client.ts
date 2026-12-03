import axios, { AxiosHeaders } from "axios";
import type { AxiosInstance, InternalAxiosRequestConfig } from "axios";

export const DEFAULT_API_BASE_URL = "http://localhost:3000/api/v1";

export interface AuthSessionHandlers {
  getAccessToken: () => string | null;
  onAccessTokenRefreshed: (accessToken: string) => void;
  onSessionInvalidated: () => void;
}

interface RetriableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

interface RefreshPayload {
  accessToken?: unknown;
}

const AUTH_REFRESH_BYPASS_PATHS = new Set([
  "/auth/login",
  "/auth/register",
  "/auth/refresh",
]);

/*
 * Checks for disallowed ASCII characters in an API base URL:
 * - 0x00-0x1F: C0 control chars (e.g., NUL, TAB, LF, CR)
 * - 0x7F: DEL control char
 * - 0x5C: backslash ("\"), which WHATWG URL parsing normalizes to "/"
 */
function hasDisallowedChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f || code === 0x5c) {
      return true;
    }
  }
  return false;
}

function invalidApiBaseUrlError(raw?: string): Error {
  return new Error(`Invalid VITE_API_BASE_URL: "${raw}"`);
}

export function resolveApiBaseUrl(raw?: string): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    return DEFAULT_API_BASE_URL;
  }

  if (hasDisallowedChars(trimmed)) {
    throw invalidApiBaseUrlError(raw);
  }

  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//")) {
      throw invalidApiBaseUrlError(raw);
    }

    let url: URL;
    try {
      url = new URL(trimmed, "https://placeholder.invalid");
    } catch {
      throw invalidApiBaseUrlError(raw);
    }

    if (
      url.origin !== "https://placeholder.invalid" ||
      url.search !== "" ||
      url.hash !== ""
    ) {
      throw invalidApiBaseUrlError(raw);
    }

    return url.pathname.replace(/\/+$/, "") || "/";
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw invalidApiBaseUrlError(raw);
  }

  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username !== "" ||
    url.password !== "" ||
    url.search !== "" ||
    url.hash !== ""
  ) {
    throw invalidApiBaseUrlError(raw);
  }

  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

function extractNormalizedPath(rawUrl?: string): string {
  if (!rawUrl) {
    return "";
  }

  let pathname = rawUrl.trim();
  if (pathname.startsWith("http://") || pathname.startsWith("https://")) {
    try {
      pathname = new URL(pathname).pathname;
    } catch {
      return "";
    }
  }

  const withoutQuery = pathname.split(/[?#]/, 1)[0] ?? "";
  const leadingSlash = withoutQuery.startsWith("/")
    ? withoutQuery
    : `/${withoutQuery}`;
  return leadingSlash.replace(/\/+$/, "") || "/";
}

function isAuthRefreshBypassPath(url?: string): boolean {
  const normalized = extractNormalizedPath(url);
  for (const bypassPath of AUTH_REFRESH_BYPASS_PATHS) {
    if (normalized === bypassPath || normalized.endsWith(bypassPath)) {
      return true;
    }
  }
  return false;
}

let sessionHandlers: AuthSessionHandlers = {
  getAccessToken: () => null,
  onAccessTokenRefreshed: () => {},
  onSessionInvalidated: () => {},
};
let refreshInFlight: Promise<string> | null = null;
let sessionEpoch = 0;
let logoutInProgress = false;

/** Registers Redux session callbacks cleanly without introducing store/client circular imports. */
export function bindAuthSession(handlers: AuthSessionHandlers): void {
  sessionHandlers = handlers;
}

/** Clears active refresh promise and advances epoch so stale in-flight refreshes cannot revive logged-out sessions. */
export function resetAuthRefreshState(): void {
  sessionEpoch += 1;
  refreshInFlight = null;
  logoutInProgress = false;
}

/** Coordinates logout behind any active /auth/refresh so cookie clearing executes last cleanly. */
export async function beginLogoutSession(): Promise<string | null> {
  logoutInProgress = true;
  const inflight = refreshInFlight;
  if (!inflight) {
    return null;
  }

  try {
    const rotatedToken = await inflight;
    return typeof rotatedToken === "string" && rotatedToken.trim().length > 0
      ? rotatedToken
      : null;
  } catch {
    return null;
  }
}

function isLogoutEndpoint(url?: string): boolean {
  const normalized = extractNormalizedPath(url);
  return normalized === "/auth/logout" || normalized.endsWith("/auth/logout");
}

function invalidateSessionForEpoch(expectedEpoch: number): void {
  if (sessionEpoch !== expectedEpoch) {
    return;
  }
  sessionEpoch += 1;
  refreshInFlight = null;
  sessionHandlers.onSessionInvalidated();
}

export const apiClient: AxiosInstance = axios.create({
  baseURL: resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL),
  withCredentials: true,
  timeout: 15_000,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
});

function refreshAccessTokenSingleFlight(requestEpoch: number): Promise<string> {
  if (refreshInFlight) {
    return refreshInFlight;
  }

  const promise = apiClient
    .post<RefreshPayload>("/auth/refresh")
    .then((response) => {
      const token = response.data?.accessToken;
      if (typeof token !== "string" || token.trim().length === 0) {
        throw new Error("Refresh response did not include an access token");
      }
      if (sessionEpoch !== requestEpoch) {
        throw new Error("Session was cleared before refresh completed");
      }
      sessionHandlers.onAccessTokenRefreshed(token);
      return token;
    })
    .catch((refreshError: unknown) => {
      invalidateSessionForEpoch(requestEpoch);
      throw refreshError;
    })
    .finally(() => {
      if (refreshInFlight === promise) {
        refreshInFlight = null;
      }
    });

  refreshInFlight = promise;
  return promise;
}

apiClient.interceptors.request.use((config) => {
  if (isAuthRefreshBypassPath(config.url)) {
    return config;
  }

  const accessToken = sessionHandlers.getAccessToken();
  if (accessToken && accessToken.trim().length > 0) {
    const headers = AxiosHeaders.from(config.headers);
    headers.set("Authorization", `Bearer ${accessToken}`);
    config.headers = headers;
  }

  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (!axios.isAxiosError(error) || !error.response || !error.config) {
      throw error;
    }

    if (error.response.status !== 401) {
      throw error;
    }

    const originalConfig = error.config as RetriableRequestConfig;
    if (isAuthRefreshBypassPath(originalConfig.url)) {
      throw error;
    }

    if (logoutInProgress && !isLogoutEndpoint(originalConfig.url)) {
      throw error;
    }

    if (originalConfig._retry) {
      invalidateSessionForEpoch(sessionEpoch);
      throw error;
    }

    const requestEpoch = sessionEpoch;
    const freshToken = await refreshAccessTokenSingleFlight(requestEpoch);
    if (sessionEpoch !== requestEpoch) {
      throw new Error("Session was invalidated prior to retry");
    }

    originalConfig._retry = true;
    const headers = AxiosHeaders.from(originalConfig.headers);
    headers.set("Authorization", `Bearer ${freshToken}`);
    originalConfig.headers = headers;

    return apiClient.request(originalConfig);
  },
);
