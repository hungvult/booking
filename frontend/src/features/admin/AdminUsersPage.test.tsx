import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError, AxiosHeaders } from "axios";
import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { apiClient, resetAuthRefreshState } from "../../api/client";
import { createAppStore } from "../../app/store";
import { initialAuthState } from "../auth/authSlice";
import { ROLE_PERMISSIONS } from "../auth/authTypes";
import { AdminUsersPage } from "./AdminUsersPage";
import type { UserAccount, UserSummary } from "./usersApi";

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

function parseBody(data: unknown): Record<string, unknown> {
  if (typeof data === "string") {
    return JSON.parse(data) as Record<string, unknown>;
  }
  return (data ?? {}) as Record<string, unknown>;
}

function makeUser(overrides: Partial<UserSummary> = {}): UserSummary {
  return {
    id: "usr-admin-1",
    email: "admin@booking.local",
    fullName: "System Admin",
    role: "ADMIN",
    isActive: true,
    createdAt: "2027-01-01T08:00:00.000Z",
    updatedAt: "2027-01-01T08:00:00.000Z",
    ...overrides,
  };
}

function renderAdminUsers(currentUserId = "USR-ADMIN-1") {
  const store = createAppStore({
    preloadedState: {
      auth: {
        ...initialAuthState,
        status: "authenticated",
        accessToken: "admin-jwt",
        user: {
          id: currentUserId,
          email: "admin@booking.local",
          fullName: "System Admin",
          role: "ADMIN",
          permissions: [...ROLE_PERMISSIONS.ADMIN],
        },
      },
    },
  });

  return render(
    <Provider store={store}>
      <MemoryRouter>
        <AdminUsersPage />
      </MemoryRouter>
    </Provider>,
  );
}

describe("AdminUsersPage", () => {
  const originalAdapter = apiClient.defaults.adapter;

  beforeEach(() => {
    resetAuthRefreshState();
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
    resetAuthRefreshState();
  });

  it("renders loading state, user rows with case-insensitive You pill, progressive disclosure, and zero jargon", async () => {
    const users: UserSummary[] = [
      makeUser({
        id: "usr-admin-1",
        email: "admin@booking.local",
        fullName: "System Admin",
        role: "ADMIN",
        isActive: true,
      }),
      makeUser({
        id: "usr-staff-1",
        email: "staff@booking.local",
        fullName: "Booking Staff",
        role: "STAFF",
        isActive: false,
      }),
    ];

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/users") {
        return makeResponse(config, 200, {
          data: users,
          meta: { total: 2, page: 1, limit: 10, totalPages: 1 },
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderAdminUsers("USR-ADMIN-1");

    expect(screen.getByRole("status")).toHaveTextContent(
      "Loading user accounts...",
    );

    const adminRow = await screen.findByTestId("user-row-usr-admin-1");
    expect(within(adminRow).getByText("System Admin")).toBeInTheDocument();
    expect(within(adminRow).getByText("You")).toBeInTheDocument();
    expect(
      within(adminRow).getByText("admin@booking.local"),
    ).toBeInTheDocument();
    expect(within(adminRow).getByText("Active")).toBeInTheDocument();
    expect(
      within(adminRow).getByRole("button", { name: "Save role" }),
    ).toBeDisabled();

    const staffRow = screen.getByTestId("user-row-usr-staff-1");
    expect(within(staffRow).getByText("Booking Staff")).toBeInTheDocument();
    expect(within(staffRow).queryByText("You")).toBeNull();
    expect(within(staffRow).getByText("Inactive")).toBeInTheDocument();
    expect(
      within(staffRow).getByRole("button", { name: "Activate" }),
    ).toBeEnabled();

    await user.click(
      screen.getByRole("button", { name: "Role and access summary" }),
    );
    expect(
      screen.getByText(/Deactivating an account immediately signs them out\./),
    ).toBeInTheDocument();

    const bodyText = document.body.textContent ?? "";
    expect(bodyText).not.toMatch(/Wave \d|JWT|cookie|ledger|scope|BK-PREVIEW/i);
    expect(bodyText).not.toContain("→");
    expect(bodyText).not.toContain("·");
    expect(bodyText).not.toMatch(/\bpreview\b/i);
  });

  it("filters by role, status, page size, paginates with Math.max(1, totalPages), and resets filters without sending search", async () => {
    const recordedParams: Array<Record<string, unknown>> = [];

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/users") {
        const params = (config.params ?? {}) as Record<string, unknown>;
        recordedParams.push(params);
        const page = Number(params.page ?? 1);
        if (params.role === "CUSTOMER") {
          return makeResponse(config, 200, {
            data: [],
            meta: { total: 0, page: 1, limit: 20, totalPages: 0 },
          });
        }
        return makeResponse(config, 200, {
          data: [
            makeUser({
              id: `usr-p${page}`,
              email: `user${page}@booking.local`,
              fullName: `User Page ${page}`,
              role: "STAFF",
            }),
          ],
          meta: {
            total: 25,
            page,
            limit: Number(params.limit ?? 10),
            totalPages: 3,
          },
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderAdminUsers();

    await screen.findByText("User Page 1");
    expect(recordedParams[0]).toEqual({ page: 1, limit: 10 });

    await user.selectOptions(screen.getByLabelText("Role"), "STAFF");
    await waitFor(() =>
      expect(recordedParams.at(-1)).toEqual({
        role: "STAFF",
        page: 1,
        limit: 10,
      }),
    );

    await user.selectOptions(screen.getByLabelText("Status"), "false");
    await waitFor(() =>
      expect(recordedParams.at(-1)).toEqual({
        role: "STAFF",
        isActive: false,
        page: 1,
        limit: 10,
      }),
    );

    await user.selectOptions(screen.getByLabelText("Per page"), "20");
    await waitFor(() =>
      expect(recordedParams.at(-1)).toEqual({
        role: "STAFF",
        isActive: false,
        page: 1,
        limit: 20,
      }),
    );

    await user.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() =>
      expect(recordedParams.at(-1)).toEqual({
        role: "STAFF",
        isActive: false,
        page: 2,
        limit: 20,
      }),
    );
    expect(await screen.findByText("User Page 2")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Role"), "CUSTOMER");
    expect(
      await screen.findByText("No user accounts match these filters."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("navigation", { name: "Pagination" }),
    ).toHaveTextContent("Page 1 of 1");

    for (const params of recordedParams) {
      expect(params).not.toHaveProperty("search");
    }

    await user.click(
      screen.getAllByRole("button", { name: "Reset filters" })[0],
    );
    await waitFor(() =>
      expect(recordedParams.at(-1)).toEqual({ page: 1, limit: 10 }),
    );
    expect(await screen.findByText("User Page 1")).toBeInTheDocument();
  });

  it("displays ApiErrorBanner with Retry when loading fails and recovers on retry", async () => {
    let attempt = 0;

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/users") {
        attempt += 1;
        if (attempt === 1) {
          throw makeHttpError(config, 500, {
            statusCode: 500,
            code: "INTERNAL_ERROR",
            message: "Unable to load user accounts.",
            details: [],
          });
        }
        return makeResponse(config, 200, {
          data: [makeUser()],
          meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderAdminUsers();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to load user accounts.",
    );

    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("System Admin")).toBeInTheDocument();
  });

  it("enforces self-deactivation guard with InfoTip, updates another user's role & status while preserving createdAt, and prevents overlapping mutations", async () => {
    let staffState: UserSummary = makeUser({
      id: "usr-staff-2",
      email: "staff2@booking.local",
      fullName: "Staff Member",
      role: "STAFF",
      isActive: true,
      createdAt: "2026-11-15T10:00:00.000Z",
      updatedAt: "2026-11-15T10:00:00.000Z",
    });
    const selfUser = makeUser({
      id: "usr-admin-1",
      email: "admin@booking.local",
      fullName: "System Admin",
      role: "ADMIN",
      isActive: true,
    });

    let resolveRolePatch:
      ((res: AxiosResponse<UserAccount>) => void) | undefined;
    let rolePatchConfig: InternalAxiosRequestConfig | undefined;
    const mutationRequests: Array<{
      url: string;
      body: Record<string, unknown>;
    }> = [];
    let listCalls = 0;

    apiClient.defaults.adapter = (config) => {
      if (config.url === "/users" && config.method === "get") {
        listCalls += 1;
        return Promise.resolve(
          makeResponse(config, 200, {
            data: [selfUser, staffState],
            meta: { total: 2, page: 1, limit: 10, totalPages: 1 },
          }),
        );
      }
      if (
        config.url === "/users/usr-staff-2/role" &&
        config.method === "patch"
      ) {
        const body = parseBody(config.data);
        mutationRequests.push({ url: config.url, body });
        rolePatchConfig = config;
        return new Promise((resolve) => {
          resolveRolePatch = resolve;
        });
      }
      if (
        config.url === "/users/usr-staff-2/status" &&
        config.method === "patch"
      ) {
        const body = parseBody(config.data);
        mutationRequests.push({ url: config.url, body });
        staffState = {
          ...staffState,
          isActive: Boolean(body.isActive),
          updatedAt: "2027-01-05T12:00:00.000Z",
        };
        const accountResponse: UserAccount = {
          id: staffState.id,
          email: staffState.email,
          fullName: staffState.fullName,
          role: staffState.role,
          isActive: staffState.isActive,
        };
        return Promise.resolve(makeResponse(config, 200, accountResponse));
      }
      return Promise.reject(makeHttpError(config, 404, {}));
    };

    const user = userEvent.setup();
    renderAdminUsers("USR-ADMIN-1");

    const selfRow = await screen.findByTestId("user-row-usr-admin-1");
    const selfDeactivateBtn = within(selfRow).getByRole("button", {
      name: "Deactivate",
    });
    expect(selfDeactivateBtn).toBeDisabled();
    await user.click(
      within(selfRow).getByRole("button", {
        name: "Account deactivation help",
      }),
    );
    expect(
      within(selfRow).getByText("You cannot deactivate your own account."),
    ).toBeInTheDocument();

    const staffRow = screen.getByTestId("user-row-usr-staff-2");
    const roleSelect = within(staffRow).getByLabelText("Role for Staff Member");
    await user.selectOptions(roleSelect, "ADMIN");
    const saveRoleBtn = within(staffRow).getByRole("button", {
      name: "Save role",
    });
    expect(saveRoleBtn).toBeEnabled();

    await user.click(saveRoleBtn);
    await waitFor(() => expect(mutationRequests).toHaveLength(1));
    expect(mutationRequests[0]).toEqual({
      url: "/users/usr-staff-2/role",
      body: { role: "ADMIN" },
    });

    // Busy guard: all row buttons are disabled while mutation is in flight.
    expect(
      within(staffRow).getByRole("button", { name: "Deactivate" }),
    ).toBeDisabled();
    expect(
      within(staffRow).getByRole("button", { name: "Saving..." }),
    ).toBeDisabled();

    staffState = {
      ...staffState,
      role: "ADMIN",
      updatedAt: "2027-01-05T11:00:00.000Z",
    };
    const roleResponse: UserAccount = {
      id: staffState.id,
      email: staffState.email,
      fullName: staffState.fullName,
      role: "ADMIN",
      isActive: true,
    };

    await act(async () => {
      resolveRolePatch?.(
        makeResponse(
          rolePatchConfig as InternalAxiosRequestConfig,
          200,
          roleResponse,
        ),
      );
    });

    expect(await screen.findByText("Role updated.")).toBeInTheDocument();
    await waitFor(() => expect(listCalls).toBe(2));
    expect(
      within(staffRow).getByRole("button", { name: "Save role" }),
    ).toBeDisabled();

    // Verify createdAt is preserved inside collapsed Account details.
    await user.click(within(staffRow).getByText("Account details"));
    expect(within(staffRow).getByText(/Nov 15, 2026/)).toBeInTheDocument();

    await user.click(
      within(staffRow).getByRole("button", { name: "Deactivate" }),
    );
    expect(
      await screen.findByText("User account deactivated."),
    ).toBeInTheDocument();
    expect(mutationRequests[1]).toEqual({
      url: "/users/usr-staff-2/status",
      body: { isActive: false },
    });
    expect(within(staffRow).getByText("Inactive")).toBeInTheDocument();
    expect(
      within(staffRow).getByRole("button", { name: "Activate" }),
    ).toBeEnabled();
    await waitFor(() => expect(listCalls).toBe(3));
  });

  it("surfaces 409 Conflict via ApiErrorBanner, resets role select, and allows retry cleanly", async () => {
    let failFirstRoleUpdate = true;
    const adminUser = makeUser({
      id: "usr-admin-1",
      role: "ADMIN",
      isActive: true,
    });

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/users" && config.method === "get") {
        return makeResponse(config, 200, {
          data: [adminUser],
          meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
        });
      }
      if (
        config.url === "/users/usr-admin-1/role" &&
        config.method === "patch"
      ) {
        if (failFirstRoleUpdate) {
          failFirstRoleUpdate = false;
          throw makeHttpError(config, 409, {
            statusCode: 409,
            code: "LAST_ACTIVE_ADMIN",
            message: "Cannot demote the last active administrator",
            details: [],
          });
        }
        adminUser.role = "STAFF";
        return makeResponse(config, 200, {
          id: adminUser.id,
          email: adminUser.email,
          fullName: adminUser.fullName,
          role: "STAFF",
          isActive: true,
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderAdminUsers("usr-admin-1");

    const row = await screen.findByTestId("user-row-usr-admin-1");
    const roleSelect = within(row).getByLabelText("Role for System Admin");
    await user.selectOptions(roleSelect, "STAFF");
    await user.click(within(row).getByRole("button", { name: "Save role" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Cannot demote the last active administrator",
    );
    expect(roleSelect).toHaveValue("ADMIN");
    expect(
      within(row).getByRole("button", { name: "Save role" }),
    ).toBeDisabled();

    // Retry cleanly after conflict clears (e.g., another admin promoted).
    await user.selectOptions(roleSelect, "STAFF");
    await user.click(within(row).getByRole("button", { name: "Save role" }));
    expect(await screen.findByText("Role updated.")).toBeInTheDocument();
    expect(roleSelect).toHaveValue("STAFF");
  });
});
