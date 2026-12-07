import { render, screen, waitFor, within } from "@testing-library/react";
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
    expect(
      screen.getByRole("heading", { name: "Book a time slot" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Browse services" })).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ href: expect.stringMatching(/\/$/) }),
      ]),
    );
    expect(
      screen.getByRole("heading", { name: "My bookings" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Coming soon")).toBeNull();
    expect(screen.getByRole("link", { name: "View bookings" })).toHaveAttribute(
      "href",
      "/customer/bookings",
    );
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
          serviceUnits: [
            {
              id: "unit-route-1",
              serviceId: "svc-route-1",
              name: "Studio A",
              isActive: true,
              createdAt: "2026-12-01T00:00:00.000Z",
              updatedAt: "2026-12-01T00:00:00.000Z",
            },
          ],
          upcomingSchedules: [],
          createdAt: "2026-12-01T00:00:00.000Z",
          updatedAt: "2026-12-01T00:00:00.000Z",
        });
      }
      if (config.url === "/services/svc-route-1/availability") {
        return makeResponse(config, 200, {
          serviceId: "svc-route-1",
          serviceUnits: [
            { id: "unit-route-1", name: "Studio A", isActive: true },
          ],
          slots: [],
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

  it("mounts /staff/catalog and /staff/schedules under ProtectedLayout with grouped Operations nav and exact /staff matching", async () => {
    apiClient.defaults.adapter = async (config) => {
      if (
        config.url === "/categories/manage" ||
        config.url === "/providers/manage" ||
        config.url === "/services/manage" ||
        config.url === "/schedules/manage"
      ) {
        return makeResponse(config, 200, {
          data: [],
          meta: { total: 0, page: 1, limit: 10, totalPages: 1 },
        });
      }
      throw makeHttpError(config, 404, {});
    };

    renderRouter("/staff/catalog", {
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
      await screen.findByRole("heading", { name: "Catalog" }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("banner")).getByText("Catalog"),
    ).toBeInTheDocument();

    const sidebar = screen.getByRole("complementary", {
      name: "Workspace navigation",
    });
    expect(within(sidebar).getAllByText("Operations")).toHaveLength(1);
    const catalogLink = within(sidebar).getByRole("link", { name: "Catalog" });
    const schedulesLink = within(sidebar).getByRole("link", {
      name: "Schedules",
    });
    const operationsLink = within(sidebar).getByRole("link", {
      name: "Operations workspace",
    });

    expect(catalogLink).toHaveAttribute("aria-current", "page");
    expect(operationsLink).not.toHaveAttribute("aria-current", "page");
    expect(schedulesLink).toHaveAttribute("href", "/staff/schedules");

    await userEvent.setup().click(schedulesLink);
    expect(
      await screen.findByRole("heading", { name: "Schedules" }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("banner")).getByText("Schedules"),
    ).toBeInTheDocument();
    expect(schedulesLink).toHaveAttribute("aria-current", "page");
    expect(operationsLink).not.toHaveAttribute("aria-current", "page");
  });

  it("allows partial provider:manage access to /staff/catalog and blocks missing schedule:manage on /staff/schedules", async () => {
    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/providers/manage") {
        return makeResponse(config, 200, {
          data: [],
          meta: { total: 0, page: 1, limit: 10, totalPages: 1 },
        });
      }
      throw makeHttpError(config, 404, {});
    };

    renderRouter("/staff/catalog", {
      status: "authenticated",
      accessToken: "partial-jwt",
      user: {
        id: "u-partial",
        email: "providers@booking.local",
        fullName: "Provider Editor",
        role: "STAFF",
        permissions: ["provider:manage"],
      },
    });

    expect(
      await screen.findByRole("heading", { name: "Catalog" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Providers" })).toBeInTheDocument();

    const sidebar = screen.getByRole("complementary", {
      name: "Workspace navigation",
    });
    expect(
      within(sidebar).queryByRole("link", { name: "Operations workspace" }),
    ).toBeNull();
    expect(
      within(sidebar).queryByRole("link", { name: "Schedules" }),
    ).toBeNull();

    renderRouter("/staff/schedules", {
      status: "authenticated",
      accessToken: "partial-jwt",
      user: {
        id: "u-partial-2",
        email: "services@booking.local",
        fullName: "Service Editor",
        role: "STAFF",
        permissions: ["service:manage"],
      },
    });

    expect(
      await screen.findByRole("heading", { name: "Access restricted" }),
    ).toBeInTheDocument();
  });

  it("links Staff and Admin dashboard cards directly to /staff/catalog and /staff/schedules", async () => {
    renderRouter("/staff", {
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
      await screen.findByRole("link", { name: "Open catalog" }),
    ).toHaveAttribute("href", "/staff/catalog");
    expect(
      screen.getByRole("link", { name: "Open schedules" }),
    ).toHaveAttribute("href", "/staff/schedules");

    renderRouter("/admin", {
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

    const catalogLinks = await screen.findAllByRole("link", {
      name: "Open catalog",
    });
    expect(catalogLinks.at(-1)).toHaveAttribute("href", "/staff/catalog");
    const scheduleLinks = screen.getAllByRole("link", {
      name: "Open schedules",
    });
    expect(scheduleLinks.at(-1)).toHaveAttribute("href", "/staff/schedules");
  });

  it("mounts /customer/bookings under ProtectedLayout with exact /customer NavLink matching and blocks missing booking:read_own", async () => {
    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/bookings/me") {
        return makeResponse(config, 200, {
          data: [],
          meta: { total: 0, page: 1, limit: 10, totalPages: 1 },
        });
      }
      throw makeHttpError(config, 404, {});
    };

    renderRouter("/customer/bookings", {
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
      await screen.findByRole("heading", { name: "My bookings" }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("banner")).getByText("My bookings"),
    ).toBeInTheDocument();

    const sidebar = screen.getByRole("complementary", {
      name: "Workspace navigation",
    });
    expect(within(sidebar).getAllByText("Self service")).toHaveLength(1);
    const customerWorkspaceLink = within(sidebar).getByRole("link", {
      name: "Customer workspace",
    });
    const myBookingsLink = within(sidebar).getByRole("link", {
      name: "My bookings",
    });

    expect(myBookingsLink).toHaveAttribute("aria-current", "page");
    expect(customerWorkspaceLink).not.toHaveAttribute("aria-current", "page");
    expect(customerWorkspaceLink).toHaveAttribute("href", "/customer");

    await userEvent.setup().click(customerWorkspaceLink);
    expect(
      await screen.findByRole("heading", { name: "Customer workspace" }),
    ).toBeInTheDocument();
    expect(
      within(screen.getAllByRole("banner")[0]).getByText("Customer workspace"),
    ).toBeInTheDocument();
    expect(customerWorkspaceLink).toHaveAttribute("aria-current", "page");
    expect(myBookingsLink).not.toHaveAttribute("aria-current", "page");

    renderRouter("/customer/bookings", {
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
  });

  it("mounts /staff/bookings and /staff/reports under ProtectedLayout with Operations nav, topbar titles, and live Staff dashboard cards", async () => {
    apiClient.defaults.adapter = async (config) => {
      if (
        config.url === "/services/manage" ||
        config.url === "/providers/manage"
      ) {
        return makeResponse(config, 200, {
          data: [],
          meta: { total: 0, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/bookings") {
        return makeResponse(config, 200, {
          data: [],
          meta: { total: 0, page: 1, limit: 10, totalPages: 1 },
        });
      }
      if (config.url === "/reports/bookings") {
        return makeResponse(config, 200, {
          totalBookings: 0,
          grossAmount: 0,
          cancellationFees: 0,
          realizedRevenue: 0,
          byStatus: [],
          byMonth: [],
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderRouter("/staff", {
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
      await screen.findByRole("heading", { name: "Operations workspace" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Coming soon")).toBeNull();
    expect(screen.getByRole("link", { name: "Open bookings" })).toHaveAttribute(
      "href",
      "/staff/bookings",
    );
    expect(screen.getByRole("link", { name: "Open reports" })).toHaveAttribute(
      "href",
      "/staff/reports",
    );

    const sidebar = screen.getByRole("complementary", {
      name: "Workspace navigation",
    });
    const operationsLink = within(sidebar).getByRole("link", {
      name: "Operations workspace",
    });
    const bookingsLink = within(sidebar).getByRole("link", {
      name: "Bookings",
    });
    const reportsLink = within(sidebar).getByRole("link", {
      name: "Reports",
    });

    expect(bookingsLink).toHaveAttribute("href", "/staff/bookings");
    expect(reportsLink).toHaveAttribute("href", "/staff/reports");

    await user.click(bookingsLink);
    expect(
      await screen.findByRole("heading", { name: "Bookings" }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("banner")).getByText("Bookings"),
    ).toBeInTheDocument();
    expect(bookingsLink).toHaveAttribute("aria-current", "page");
    expect(operationsLink).not.toHaveAttribute("aria-current", "page");

    await user.click(reportsLink);
    expect(
      await screen.findByRole("heading", { name: "Reports" }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("banner")).getByText("Reports"),
    ).toBeInTheDocument();
    expect(reportsLink).toHaveAttribute("aria-current", "page");
    expect(operationsLink).not.toHaveAttribute("aria-current", "page");
  });

  it("enforces partial RBAC gating between /staff/bookings (booking:read_all) and /staff/reports (report:read)", async () => {
    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services" || config.url === "/providers") {
        return makeResponse(config, 200, {
          data: [],
          meta: { total: 0, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/bookings") {
        return makeResponse(config, 200, {
          data: [],
          meta: { total: 0, page: 1, limit: 10, totalPages: 1 },
        });
      }
      if (config.url === "/reports/bookings") {
        return makeResponse(config, 200, {
          totalBookings: 0,
          grossAmount: 0,
          cancellationFees: 0,
          realizedRevenue: 0,
          byStatus: [],
          byMonth: [],
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const bookingsOnly = renderRouter("/staff/bookings", {
      status: "authenticated",
      accessToken: "partial-bookings-jwt",
      user: {
        id: "u-bookings-only",
        email: "queue@booking.local",
        fullName: "Queue Reader",
        role: "STAFF",
        permissions: ["booking:read_all"],
      },
    });
    expect(bookingsOnly).toBeDefined();

    expect(
      await screen.findByRole("heading", { name: "Bookings" }),
    ).toBeInTheDocument();
    const sidebarA = screen.getByRole("complementary", {
      name: "Workspace navigation",
    });
    expect(
      within(sidebarA).getByRole("link", { name: "Bookings" }),
    ).toBeInTheDocument();
    expect(
      within(sidebarA).queryByRole("link", { name: "Reports" }),
    ).toBeNull();

    renderRouter("/staff/reports", {
      status: "authenticated",
      accessToken: "partial-bookings-jwt",
      user: {
        id: "u-bookings-only",
        email: "queue@booking.local",
        fullName: "Queue Reader",
        role: "STAFF",
        permissions: ["booking:read_all"],
      },
    });
    expect(
      await screen.findByRole("heading", { name: "Access restricted" }),
    ).toBeInTheDocument();

    renderRouter("/staff/reports", {
      status: "authenticated",
      accessToken: "partial-reports-jwt",
      user: {
        id: "u-reports-only",
        email: "analyst@booking.local",
        fullName: "Report Analyst",
        role: "STAFF",
        permissions: ["report:read"],
      },
    });
    expect(
      await screen.findByRole("heading", { name: "Reports" }),
    ).toBeInTheDocument();
    const sidebars = screen.getAllByRole("complementary", {
      name: "Workspace navigation",
    });
    const sidebarC = sidebars[sidebars.length - 1];
    expect(
      within(sidebarC).getByRole("link", { name: "Reports" }),
    ).toBeInTheDocument();
    expect(
      within(sidebarC).queryByRole("link", { name: "Bookings" }),
    ).toBeNull();
    expect(
      within(sidebarC).queryByRole("link", { name: "Operations workspace" }),
    ).toBeNull();

    renderRouter("/staff/bookings", {
      status: "authenticated",
      accessToken: "partial-reports-jwt",
      user: {
        id: "u-reports-only",
        email: "analyst@booking.local",
        fullName: "Report Analyst",
        role: "STAFF",
        permissions: ["report:read"],
      },
    });
    expect(
      await screen.findAllByRole("heading", { name: "Access restricted" }),
    ).toHaveLength(2);
  });

  it("mounts /admin/users under ProtectedLayout with end: true on /admin, live Admin dashboard link, and 403 block for staff", async () => {
    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/users") {
        return makeResponse(config, 200, {
          data: [],
          meta: { total: 0, page: 1, limit: 10, totalPages: 1 },
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderRouter("/admin", {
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
      await screen.findByRole("heading", { name: "Admin governance" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Coming soon")).toBeNull();
    expect(screen.getByRole("link", { name: "Manage users" })).toHaveAttribute(
      "href",
      "/admin/users",
    );

    const sidebar = screen.getByRole("complementary", {
      name: "Workspace navigation",
    });
    const adminLink = within(sidebar).getByRole("link", {
      name: "Admin governance",
    });
    const adminUsersLink = within(sidebar).getByRole("link", {
      name: "User accounts",
    });
    expect(adminLink).toHaveAttribute("href", "/admin");
    expect(adminLink).toHaveAttribute("aria-current", "page");
    expect(adminUsersLink).toHaveAttribute("href", "/admin/users");
    expect(adminUsersLink).not.toHaveAttribute("aria-current", "page");

    await user.click(adminUsersLink);

    expect(
      await screen.findByRole("heading", { name: "User accounts" }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("banner")).getByText("User accounts"),
    ).toBeInTheDocument();
    expect(adminUsersLink).toHaveAttribute("aria-current", "page");
    expect(adminLink).not.toHaveAttribute("aria-current", "page");

    renderRouter("/admin/users", {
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
  });
});
