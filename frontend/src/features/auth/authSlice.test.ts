import { AxiosError, AxiosHeaders } from "axios";
import type {
  AxiosAdapter,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient, resetAuthRefreshState } from "../../api/client";
import { createAppStore } from "../../app/store";
import { ROLE_PERMISSIONS } from "./authTypes";
import {
  accessTokenUpdated,
  bootstrapSession,
  clearAuthError,
  loginUser,
  logoutUser,
  registerUser,
  selectCurrentUser,
  selectIsAuthenticated,
  selectSessionStatus,
  sessionCleared,
} from "./authSlice";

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

describe("authSlice and Redux store session flow", () => {
  const originalAdapter = apiClient.defaults.adapter;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    resetAuthRefreshState();
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
    resetAuthRefreshState();
  });

  it("bootstraps session via /auth/refresh -> /auth/me when refresh cookie is valid", async () => {
    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "/auth/refresh") {
        return makeResponse(config, 200, { accessToken: "boot-access-token" });
      }
      if (
        config.url === "/auth/me" &&
        config.headers.get("Authorization") === "Bearer boot-access-token"
      ) {
        return makeResponse(config, 200, {
          id: "u-admin",
          email: "admin@booking.local",
          fullName: "System Admin",
          role: "ADMIN",
          permissions: [...ROLE_PERMISSIONS.ADMIN],
        });
      }
      throw makeHttpError(config, 401, {
        statusCode: 401,
        code: "UNAUTHORIZED",
        message: "Authentication required",
        details: [],
      });
    };
    apiClient.defaults.adapter = adapter;

    const testStore = createAppStore({ bindClient: true });
    await testStore.dispatch(bootstrapSession());

    const state = testStore.getState();
    expect(selectSessionStatus(state)).toBe("authenticated");
    expect(selectIsAuthenticated(state)).toBe(true);
    expect(selectCurrentUser(state)?.email).toBe("admin@booking.local");
    expect(state.auth.accessToken).toBe("boot-access-token");
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it("transitions guest bootstrap cleanly to unauthenticated with no error banner", async () => {
    const adapter: AxiosAdapter = async (config) => {
      throw makeHttpError(config, 401, {
        statusCode: 401,
        code: "REFRESH_TOKEN_MISSING",
        message: "Refresh token is missing",
        details: [],
      });
    };
    apiClient.defaults.adapter = adapter;

    const testStore = createAppStore({ bindClient: true });
    await testStore.dispatch(bootstrapSession());

    const state = testStore.getState();
    expect(selectSessionStatus(state)).toBe("unauthenticated");
    expect(selectIsAuthenticated(state)).toBe(false);
    expect(selectCurrentUser(state)).toBeNull();
    expect(state.auth.accessToken).toBeNull();
    expect(state.auth.error).toBeNull();
  });

  it("deduplicates concurrent bootstrapSession dispatches under StrictMode when status !== idle", async () => {
    let meCalls = 0;
    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "/auth/me") {
        meCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      throw makeHttpError(config, 401, {
        statusCode: 401,
        code: "UNAUTHORIZED",
        message: "Authentication required",
        details: [],
      });
    };
    apiClient.defaults.adapter = adapter;

    const testStore = createAppStore({ bindClient: true });
    await Promise.all([
      testStore.dispatch(bootstrapSession()),
      testStore.dispatch(bootstrapSession()),
    ]);

    expect(meCalls).toBe(1);
  });

  it("handles loginUser success, Spec 4.4 error capture, and clearAuthError", async () => {
    const adapter: AxiosAdapter = async (config) => {
      const payload =
        typeof config.data === "string" ? JSON.parse(config.data) : config.data;
      if (
        config.url === "/auth/login" &&
        payload?.email === "staff@booking.local" &&
        payload?.password === "CorrectPass123"
      ) {
        return makeResponse(config, 200, {
          user: {
            id: "u-staff",
            email: "staff@booking.local",
            fullName: "Booking Staff",
            role: "STAFF",
            permissions: [...ROLE_PERMISSIONS.STAFF],
          },
          accessToken: "staff-token-1",
        });
      }
      throw makeHttpError(config, 401, {
        statusCode: 401,
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password",
        details: [],
      });
    };
    apiClient.defaults.adapter = adapter;

    const testStore = createAppStore({ bindClient: true });
    await testStore.dispatch(
      loginUser({ email: "staff@booking.local", password: "wrong" }),
    );
    expect(testStore.getState().auth.status).toBe("unauthenticated");
    expect(testStore.getState().auth.error).toEqual({
      statusCode: 401,
      code: "INVALID_CREDENTIALS",
      message: "Invalid email or password",
      details: [],
    });

    testStore.dispatch(clearAuthError());
    expect(testStore.getState().auth.error).toBeNull();

    await testStore.dispatch(
      loginUser({ email: "staff@booking.local", password: "CorrectPass123" }),
    );
    expect(testStore.getState().auth.status).toBe("authenticated");
    expect(testStore.getState().auth.accessToken).toBe("staff-token-1");
    expect(testStore.getState().auth.user?.role).toBe("STAFF");
    expect(localStorage.length).toBe(0);
  });

  it("registers a new customer account cleanly and updates session on token refresh or logout", async () => {
    const logoutSpy = vi.fn();
    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "/auth/register") {
        return makeResponse(config, 201, {
          user: {
            id: "u-cust",
            email: "new@booking.local",
            fullName: "New Customer",
            role: "CUSTOMER",
            permissions: [...ROLE_PERMISSIONS.CUSTOMER],
          },
          accessToken: "cust-token-1",
        });
      }
      if (config.url === "/auth/logout") {
        logoutSpy(config.headers.get("Authorization"));
        throw makeHttpError(config, 500, { message: "Server offline" });
      }
      throw makeHttpError(config, 404, {});
    };
    apiClient.defaults.adapter = adapter;

    const testStore = createAppStore({ bindClient: true });
    await testStore.dispatch(
      registerUser({
        fullName: "New Customer",
        email: "new@booking.local",
        password: "StrongPassword1!",
      }),
    );

    expect(testStore.getState().auth.status).toBe("authenticated");
    expect(testStore.getState().auth.user?.role).toBe("CUSTOMER");

    testStore.dispatch(accessTokenUpdated("rotated-token-2"));
    expect(testStore.getState().auth.accessToken).toBe("rotated-token-2");

    await testStore.dispatch(logoutUser());
    expect(logoutSpy).toHaveBeenCalledWith("Bearer rotated-token-2");
    expect(testStore.getState().auth.status).toBe("unauthenticated");
    expect(testStore.getState().auth.accessToken).toBeNull();
    expect(testStore.getState().auth.user).toBeNull();

    testStore.dispatch(sessionCleared());
    expect(testStore.getState().auth.status).toBe("unauthenticated");
  });

  it("ignores stale bootstrapSession resolution or rejection after loginUser starts", async () => {
    let releaseMe: (() => void) | undefined;
    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "/auth/me") {
        await new Promise<void>((resolve) => {
          releaseMe = resolve;
        });
        throw makeHttpError(config, 401, {
          statusCode: 401,
          code: "UNAUTHORIZED",
          message: "Expired cookie",
          details: [],
        });
      }
      if (config.url === "/auth/login") {
        throw makeHttpError(config, 401, {
          statusCode: 401,
          code: "INVALID_CREDENTIALS",
          message: "Invalid email or password",
          details: [],
        });
      }
      throw makeHttpError(config, 404, {});
    };
    apiClient.defaults.adapter = adapter;

    const testStore = createAppStore({ bindClient: true });
    const bootPromise = testStore.dispatch(bootstrapSession());
    await vi.waitFor(() => expect(releaseMe).toBeDefined());

    await testStore.dispatch(
      loginUser({ email: "staff@booking.local", password: "wrong" }),
    );
    expect(testStore.getState().auth.error?.code).toBe("INVALID_CREDENTIALS");

    releaseMe?.();
    await bootPromise;

    expect(testStore.getState().auth.error?.code).toBe("INVALID_CREDENTIALS");
    expect(testStore.getState().auth.status).toBe("unauthenticated");
  });

  it("ignores delayed bootstrapSession fulfillment after another account logs in", async () => {
    let releaseMe: (() => void) | undefined;
    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "/auth/me") {
        await new Promise<void>((resolve) => {
          releaseMe = resolve;
        });
        return makeResponse(config, 200, {
          id: "u-stale",
          email: "stale@booking.local",
          fullName: "Stale Cookie User",
          role: "CUSTOMER",
          permissions: [...ROLE_PERMISSIONS.CUSTOMER],
        });
      }
      if (config.url === "/auth/login") {
        return makeResponse(config, 200, {
          user: {
            id: "u-admin",
            email: "admin@booking.local",
            fullName: "System Admin",
            role: "ADMIN",
            permissions: [...ROLE_PERMISSIONS.ADMIN],
          },
          accessToken: "admin-jwt",
        });
      }
      throw makeHttpError(config, 404, {});
    };
    apiClient.defaults.adapter = adapter;

    const testStore = createAppStore({ bindClient: true });
    const bootPromise = testStore.dispatch(bootstrapSession());
    await vi.waitFor(() => expect(releaseMe).toBeDefined());

    await testStore.dispatch(
      loginUser({ email: "admin@booking.local", password: "ValidPassword1!" }),
    );
    releaseMe?.();
    await bootPromise;

    expect(testStore.getState().auth.user?.email).toBe("admin@booking.local");
    expect(testStore.getState().auth.accessToken).toBe("admin-jwt");
  });

  it("serializes logoutUser after an in-flight /auth/refresh so cookie clear runs last", async () => {
    const timeline: string[] = [];
    let releaseRefresh: (() => void) | undefined;

    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "/users") {
        throw makeHttpError(config, 401, {
          statusCode: 401,
          code: "INVALID_TOKEN",
          message: "Expired",
          details: [],
        });
      }
      if (config.url === "/auth/refresh") {
        timeline.push("refresh:start");
        await new Promise<void>((resolve) => {
          releaseRefresh = resolve;
        });
        timeline.push("refresh:end");
        return makeResponse(config, 200, { accessToken: "rotated-after-wait" });
      }
      if (config.url === "/auth/logout") {
        timeline.push(`logout:${String(config.headers.get("Authorization"))}`);
        return makeResponse(config, 204, null);
      }
      throw makeHttpError(config, 404, {});
    };
    apiClient.defaults.adapter = adapter;

    const testStore = createAppStore({
      bindClient: true,
      preloadedState: {
        auth: {
          status: "authenticated",
          user: {
            id: "u-admin",
            email: "admin@booking.local",
            fullName: "System Admin",
            role: "ADMIN",
            permissions: [...ROLE_PERMISSIONS.ADMIN],
          },
          accessToken: "old-token",
          isSubmitting: false,
          error: null,
        },
      },
    });

    const failingCall = apiClient.get("/users").catch(() => undefined);
    await vi.waitFor(() => expect(releaseRefresh).toBeDefined());

    const logoutPromise = testStore.dispatch(logoutUser());
    await new Promise((resolve) => setTimeout(resolve, 15));
    expect(timeline).toEqual(["refresh:start"]);

    releaseRefresh?.();
    await Promise.all([logoutPromise, failingCall]);

    expect(timeline).toEqual([
      "refresh:start",
      "refresh:end",
      "logout:Bearer rotated-after-wait",
    ]);
    expect(testStore.getState().auth.status).toBe("unauthenticated");
    expect(testStore.getState().auth.accessToken).toBeNull();
  });
});
