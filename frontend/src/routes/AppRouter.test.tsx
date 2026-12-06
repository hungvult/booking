import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError, AxiosHeaders } from "axios";
import type {
  AxiosAdapter,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from "axios";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import App from "../App";
import { apiClient, resetAuthRefreshState } from "../api/client";
import { createAppStore } from "../app/store";
import { initialAuthState } from "../features/auth/authSlice";
import type { AuthState } from "../features/auth/authSlice";
import { ROLE_PERMISSIONS } from "../features/auth/authTypes";
import { AppRouter } from "./AppRouter";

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

function renderRouter(
  initialPath: string,
  authOverride: Partial<AuthState>,
  useFullAppBoot = false,
) {
  const testStore = createAppStore({
    bindClient: true,
    preloadedState: {
      auth: {
        ...initialAuthState,
        ...authOverride,
      },
    },
  });

  render(
    <Provider store={testStore}>
      <MemoryRouter initialEntries={[initialPath]}>
        {useFullAppBoot ? <App /> : <AppRouter />}
      </MemoryRouter>
    </Provider>,
  );

  return testStore;
}

describe("AppRouter, ProtectedLayout, and Role Dashboards", () => {
  const originalAdapter = apiClient.defaults.adapter;

  beforeEach(() => {
    resetAuthRefreshState();
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
    resetAuthRefreshState();
  });

  it("redirects /dashboard based on role/permissions and shows customer workspace cleanly", async () => {
    renderRouter("/dashboard", {
      status: "authenticated",
      accessToken: "cust-jwt",
      user: {
        id: "u-cust",
        email: "customer@booking.local",
        fullName: "Sample Customer",
        role: "CUSTOMER",
        permissions: [...ROLE_PERMISSIONS.CUSTOMER],
      },
    });

    expect(
      await screen.findByRole("heading", { name: "Customer workspace" }),
    ).toBeInTheDocument();
    const accountSummary = screen.getByText("Account details");
    const accountDetails = accountSummary.closest("details");
    expect(accountDetails).not.toBeNull();
    expect(accountDetails).not.toHaveAttribute("open");
    expect(screen.getByText("Booking: Read own")).toBeInTheDocument();
    expect(screen.queryByText(/Wave \d/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/\/api\/v1\//)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Admin governance" })).toBeNull();
    expect(
      screen.queryByRole("link", { name: "Operations workspace" }),
    ).toBeNull();
  });

  it("blocks staff on /admin with HTTP 403 and hides Admin governance link", async () => {
    renderRouter("/admin", {
      status: "authenticated",
      accessToken: "staff-jwt",
      user: {
        id: "u-staff",
        email: "staff@booking.local",
        fullName: "Booking Staff",
        role: "STAFF",
        permissions: [...ROLE_PERMISSIONS.STAFF],
      },
    });

    expect(
      await screen.findByRole("heading", { name: "Access restricted" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Operations workspace" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Admin governance" })).toBeNull();
  });

  it("allows admin to access inherited /staff operations workspace cleanly", async () => {
    renderRouter("/staff", {
      status: "authenticated",
      accessToken: "admin-jwt",
      user: {
        id: "u-admin",
        email: "admin@booking.local",
        fullName: "System Admin",
        role: "ADMIN",
        permissions: [...ROLE_PERMISSIONS.ADMIN],
      },
    });

    expect(
      await screen.findByRole("heading", { name: "Operations workspace" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Admin governance" }),
    ).toBeInTheDocument();
  });

  it("preserves protected /admin access across full app session bootstrap via /auth/refresh -> /auth/me", async () => {
    const adapter: AxiosAdapter = async (config) => {
      if (config.url === "/auth/refresh") {
        await new Promise((resolve) => setTimeout(resolve, 10));
        return makeResponse(config, 200, {
          accessToken: "rehydrated-admin-jwt",
        });
      }
      if (
        config.url === "/auth/me" &&
        config.headers.get("Authorization") === "Bearer rehydrated-admin-jwt"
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

    renderRouter(
      "/admin",
      { status: "idle", user: null, accessToken: null },
      true,
    );

    expect(
      await screen.findByRole("heading", { name: "Admin governance" }),
    ).toBeInTheDocument();
    expect(screen.getByText("User: Manage")).toBeInTheDocument();
  });

  it("supports mobile drawer toggle and ProtectedLayout sign out returning to /login", async () => {
    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/auth/logout") {
        return makeResponse(config, 204, null);
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    const store = renderRouter("/staff", {
      status: "authenticated",
      accessToken: "staff-jwt",
      user: {
        id: "u-staff",
        email: "staff@booking.local",
        fullName: "Booking Staff",
        role: "STAFF",
        permissions: [...ROLE_PERMISSIONS.STAFF],
      },
    });

    const toggleButton = screen.getByRole("button", {
      name: "Open navigation",
    });
    await user.click(toggleButton);
    expect(toggleButton).toHaveAttribute("aria-expanded", "true");

    await user.keyboard("{Escape}");
    expect(toggleButton).toHaveAttribute("aria-expanded", "false");

    await user.click(screen.getByRole("button", { name: "Sign out" }));

    await waitFor(() =>
      expect(store.getState().auth.status).toBe("unauthenticated"),
    );
    expect(
      await screen.findByRole("heading", { name: "Sign in" }),
    ).toBeInTheDocument();
  });

  it("routes /services/:id under PublicLayout to ServiceDetailPage", async () => {
    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/svc-route-1") {
        return makeResponse(config, 200, {
          id: "svc-route-1",
          providerId: "prov-1",
          categoryId: "cat-1",
          name: "Evening Pilates",
          description: null,
          durationMinutes: 50,
          price: 200000,
          capacity: 8,
          bookingMode: "SHARED_ONLY",
          isActive: true,
          provider: {
            id: "prov-1",
            name: "Studio One",
            address: null,
            phone: null,
            isActive: true,
          },
          category: {
            id: "cat-1",
            name: "Pilates",
            slug: "pilates",
            isActive: true,
          },
          upcomingSchedules: [],
          createdAt: "2026-12-01T00:00:00.000Z",
          updatedAt: "2026-12-01T00:00:00.000Z",
        });
      }
      throw makeHttpError(config, 404, {});
    };

    renderRouter("/services/svc-route-1", {
      status: "unauthenticated",
      user: null,
      accessToken: null,
    });

    expect(
      await screen.findByRole("heading", { name: "Evening Pilates" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("banner")).toBeInTheDocument();
  });
});
