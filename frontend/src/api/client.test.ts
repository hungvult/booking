import { AxiosError, AxiosHeaders } from "axios";
import type {
  AxiosAdapter,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  apiClient,
  bindAuthSession,
  DEFAULT_API_BASE_URL,
  resetAuthRefreshState,
  resolveApiBaseUrl,
} from "./client";

function makeResponse<T>(
  config: InternalAxiosRequestConfig,
  status: number,
  data: T,
): AxiosResponse<T> {
  return {
    data,
    status,
    statusText: String(status),
    headers: new AxiosHeaders(),
    config,
  };
}

function makeHttpError(
  config: InternalAxiosRequestConfig,
  status: number,
  data: unknown,
): AxiosError {
  return new AxiosError(
    `HTTP ${status}`,
    "ERR_BAD_REQUEST",
    config,
    {},
    makeResponse(config, status, data),
  );
}

describe("apiClient auth interceptors", () => {
  const originalAdapter = apiClient.defaults.adapter;
  let currentToken: string | null = null;
  const onAccessTokenRefreshed = vi.fn<(token: string) => void>((token) => {
    currentToken = token;
  });
  const onSessionInvalidated = vi.fn<() => void>(() => {
    currentToken = null;
  });

  beforeEach(() => {
    currentToken = null;
    vi.clearAllMocks();
    resetAuthRefreshState();
    bindAuthSession({
      getAccessToken: () => currentToken,
      onAccessTokenRefreshed,
      onSessionInvalidated,
    });
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
    resetAuthRefreshState();
  });

  it("keeps resolveApiBaseUrl validation strict", () => {
    expect(resolveApiBaseUrl(undefined)).toBe(DEFAULT_API_BASE_URL);
    expect(resolveApiBaseUrl("/api/v1/")).toBe("/api/v1");
    expect(() => resolveApiBaseUrl("//evil.example")).toThrow();
  });

  it("attaches Bearer token for protected endpoints but skips public auth routes", async () => {
    currentToken = "initial-access-token";
    const capturedAuthHeaders: Record<string, string | undefined> = {};

    const adapter: AxiosAdapter = async (config) => {
      const authValue = config.headers.get("Authorization");
      capturedAuthHeaders[config.url ?? ""] =
        typeof authValue === "string" ? authValue : undefined;
      return makeResponse(config, 200, { ok: true });
    };
    apiClient.defaults.adapter = adapter;

    await apiClient.get("/auth/me");
    await apiClient.post("/auth/login", { email: "a@b.co", password: "pw" });
    await apiClient.post("/auth/register", {
      email: "a@b.co",
      password: "Password123",
      fullName: "Alex Nguyen",
    });

    expect(capturedAuthHeaders["/auth/me"]).toBe("Bearer initial-access-token");
    expect(capturedAuthHeaders["/auth/login"]).toBeUndefined();
    expect(capturedAuthHeaders["/auth/register"]).toBeUndefined();
  });

  it("deduplicates concurrent 401 responses into a single refresh call and retries all", async () => {
    currentToken = "expired-token";
    let refreshCalls = 0;

    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "/auth/refresh") {
        refreshCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 15));
        return makeResponse(config, 200, { accessToken: "fresh-token-123" });
      }

      const authHeader = config.headers.get("Authorization");
      if (authHeader === "Bearer fresh-token-123") {
        return makeResponse(config, 200, { endpoint: config.url });
      }

      throw makeHttpError(config, 401, {
        statusCode: 401,
        code: "INVALID_TOKEN",
        message: "Invalid or expired access token",
        details: [],
      });
    };
    apiClient.defaults.adapter = adapter;

    const [first, second] = await Promise.all([
      apiClient.get<{ endpoint: string }>("/auth/me"),
      apiClient.get<{ endpoint: string }>("/users"),
    ]);

    expect(refreshCalls).toBe(1);
    expect(onAccessTokenRefreshed).toHaveBeenCalledTimes(1);
    expect(onAccessTokenRefreshed).toHaveBeenCalledWith("fresh-token-123");
    expect(first.data.endpoint).toBe("/auth/me");
    expect(second.data.endpoint).toBe("/users");
  });

  it("never triggers refresh on /auth/login or /auth/refresh 401 and does not loop", async () => {
    let refreshCalls = 0;
    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "/auth/refresh") {
        refreshCalls += 1;
      }
      throw makeHttpError(config, 401, {
        statusCode: 401,
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password",
        details: [],
      });
    };
    apiClient.defaults.adapter = adapter;

    await expect(
      apiClient.post("/auth/login", { email: "a@b.co", password: "wrong" }),
    ).rejects.toMatchObject({ response: { status: 401 } });
    expect(refreshCalls).toBe(0);
    expect(onSessionInvalidated).not.toHaveBeenCalled();

    currentToken = "expired-token";
    await expect(apiClient.get("/auth/me")).rejects.toMatchObject({
      response: { status: 401 },
    });
    expect(refreshCalls).toBe(1);
    expect(onSessionInvalidated).toHaveBeenCalledTimes(1);
  });

  it("never retries a protected request twice if the retried request still returns 401", async () => {
    currentToken = "stale-token";
    let meCalls = 0;
    let refreshCalls = 0;

    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "/auth/refresh") {
        refreshCalls += 1;
        return makeResponse(config, 200, {
          accessToken: "still-rejected-token",
        });
      }
      meCalls += 1;
      throw makeHttpError(config, 401, {
        statusCode: 401,
        code: "INVALID_TOKEN",
        message: "Invalid or expired access token",
        details: [],
      });
    };
    apiClient.defaults.adapter = adapter;

    await expect(apiClient.get("/auth/me")).rejects.toMatchObject({
      response: { status: 401 },
    });

    expect(refreshCalls).toBe(1);
    expect(meCalls).toBe(2);
    expect(onSessionInvalidated).toHaveBeenCalledTimes(1);
  });

  it("discards a late refresh response when resetAuthRefreshState fires concurrently", async () => {
    currentToken = "old-token";
    let releaseRefresh: (() => void) | undefined;

    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "/auth/refresh") {
        await new Promise<void>((resolve) => {
          releaseRefresh = resolve;
        });
        return makeResponse(config, 200, { accessToken: "zombie-token" });
      }
      throw makeHttpError(config, 401, {
        statusCode: 401,
        code: "INVALID_TOKEN",
        message: "Expired",
        details: [],
      });
    };
    apiClient.defaults.adapter = adapter;

    const pendingRequest = apiClient.get("/auth/me");
    await vi.waitFor(() => expect(releaseRefresh).toBeDefined());

    resetAuthRefreshState();
    currentToken = null;
    releaseRefresh?.();

    await expect(pendingRequest).rejects.toThrow();
    expect(onAccessTokenRefreshed).not.toHaveBeenCalled();
    expect(currentToken).toBeNull();
  });
});
