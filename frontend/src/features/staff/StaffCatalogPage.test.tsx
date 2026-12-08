import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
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
import type { Permission } from "../auth/authTypes";
import type {
  Category,
  Provider as CatalogProvider,
  ServiceSummary,
} from "../catalog/catalogTypes";
import { StaffCatalogPage } from "./StaffCatalogPage";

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

const CATEGORIES: Category[] = [
  {
    id: "cat-1",
    name: "Fitness",
    slug: "fitness",
    isActive: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "cat-2",
    name: "Wellness",
    slug: "wellness",
    isActive: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
];

const PROVIDERS: CatalogProvider[] = [
  {
    id: "prov-1",
    name: "Central Fitness",
    address: "12 Nguyen Hue",
    phone: "02838210100",
    isActive: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
];

const SERVICES: ServiceSummary[] = [
  {
    id: "svc-1",
    providerId: "prov-1",
    categoryId: "cat-1",
    name: "Morning Strength",
    description: "Small group strength session",
    durationMinutes: 60,
    price: 150000,
    capacity: 12,
    bookingMode: "SHARED_ONLY",
    isActive: true,
    provider: {
      id: "prov-1",
      name: "Central Fitness",
      address: "12 Nguyen Hue",
      phone: "02838210100",
      isActive: true,
    },
    category: {
      id: "cat-1",
      name: "Fitness",
      slug: "fitness",
      isActive: true,
    },
    serviceUnits: [
      {
        id: "unit-1",
        serviceId: "svc-1",
        name: "Default",
        isActive: true,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
    ],
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
];

function renderCatalogPage(permissions: readonly Permission[]) {
  const store = createAppStore({
    bindClient: true,
    preloadedState: {
      auth: {
        ...initialAuthState,
        status: "authenticated",
        accessToken: "staff-jwt",
        user: {
          id: "u-staff",
          email: "staff@booking.local",
          fullName: "Operations Staff",
          role: "STAFF",
          permissions: [...permissions],
        },
      },
    },
  });

  render(
    <Provider store={store}>
      <MemoryRouter>
        <StaffCatalogPage />
      </MemoryRouter>
    </Provider>,
  );
}

describe("StaffCatalogPage", () => {
  const originalAdapter = apiClient.defaults.adapter;

  beforeEach(() => {
    resetAuthRefreshState();
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
    resetAuthRefreshState();
  });

  it("scopes tabs to service:manage and uses public providers fallback without calling /providers/manage", async () => {
    const requestedUrls: string[] = [];
    apiClient.defaults.adapter = async (config) => {
      requestedUrls.push(config.url ?? "");
      if (config.url === "/categories/manage") {
        return makeResponse(config, 200, {
          data: CATEGORIES,
          meta: { total: 2, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/providers") {
        return makeResponse(config, 200, {
          data: PROVIDERS,
          meta: { total: 1, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/services/manage") {
        return makeResponse(config, 200, {
          data: SERVICES,
          meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
        });
      }
      throw makeHttpError(config, 403, {
        statusCode: 403,
        code: "FORBIDDEN",
        message: "Forbidden",
        details: [],
      });
    };

    renderCatalogPage(["service:manage"]);

    expect(await screen.findByText("Morning Strength")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Services" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Categories" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Providers" })).toBeNull();
    expect(requestedUrls).toContain("/providers");
    expect(requestedUrls).not.toContain("/providers/manage");
  });

  it("auto-selects Providers tab when caller has only provider:manage", async () => {
    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/providers/manage") {
        return makeResponse(config, 200, {
          data: PROVIDERS,
          meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
        });
      }
      throw makeHttpError(config, 404, {});
    };

    renderCatalogPage(["provider:manage"]);

    expect(await screen.findByText("Central Fitness")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Providers" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.queryByRole("tab", { name: "Services" })).toBeNull();
    expect(screen.queryByRole("tab", { name: "Categories" })).toBeNull();
  });

  it("filters and paginates services via /services/manage", async () => {
    const captured: InternalAxiosRequestConfig[] = [];
    apiClient.defaults.adapter = async (config) => {
      captured.push(config);
      if (config.url === "/categories/manage") {
        return makeResponse(config, 200, {
          data: CATEGORIES,
          meta: { total: 2, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/providers/manage") {
        return makeResponse(config, 200, {
          data: PROVIDERS,
          meta: { total: 1, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/services/manage" && config.method === "get") {
        return makeResponse(config, 200, {
          data: SERVICES,
          meta: {
            total: 15,
            page: config.params?.page ?? 1,
            limit: 10,
            totalPages: 2,
          },
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderCatalogPage(ROLE_PERMISSIONS.STAFF);

    expect(await screen.findByText("Morning Strength")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Schedules" })).toHaveAttribute(
      "href",
      "/staff/schedules?serviceId=svc-1",
    );

    await user.selectOptions(screen.getByLabelText("Status"), "active");
    await waitFor(() => {
      const lastList = [...captured]
        .reverse()
        .find((req) => req.url === "/services/manage");
      expect(lastList?.params?.isActive).toBe(true);
    });

    await user.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => {
      const lastList = [...captured]
        .reverse()
        .find((req) => req.url === "/services/manage");
      expect(lastList?.params?.page).toBe(2);
    });
  });

  it("validates bounds, shows InfoTip, and creates services with providerId", async () => {
    const captured: InternalAxiosRequestConfig[] = [];
    apiClient.defaults.adapter = async (config) => {
      captured.push(config);
      if (config.url === "/categories/manage") {
        return makeResponse(config, 200, {
          data: CATEGORIES,
          meta: { total: 2, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/providers/manage") {
        return makeResponse(config, 200, {
          data: PROVIDERS,
          meta: { total: 1, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/services/manage" && config.method === "get") {
        return makeResponse(config, 200, {
          data: SERVICES,
          meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
        });
      }
      if (config.url === "/services" && config.method === "post") {
        const body = parseBody(config.data);
        return makeResponse(config, 201, {
          ...SERVICES[0],
          id: "svc-2",
          name: String(body.name),
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderCatalogPage(ROLE_PERMISSIONS.STAFF);

    expect(await screen.findByText("Morning Strength")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "New service" }));
    await user.click(screen.getByRole("button", { name: "Booking modes" }));
    expect(screen.getByText(/Shared only:/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Service name"), {
      target: { value: "Flow" },
    });
    fireEvent.change(screen.getByLabelText("Duration (minutes)"), {
      target: { value: "20000" },
    });
    await user.click(screen.getByRole("button", { name: "Create service" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/10,080/);

    fireEvent.change(screen.getByLabelText("Duration (minutes)"), {
      target: { value: "45" },
    });
    await user.click(screen.getByRole("button", { name: "Create service" }));

    await waitFor(() => {
      const postReq = captured.find(
        (req) => req.url === "/services" && req.method === "post",
      );
      expect(postReq).toBeDefined();
      const body = parseBody(postReq?.data);
      expect(body.providerId).toBe("prov-1");
      expect(body.categoryId).toBe("cat-1");
      expect(body.durationMinutes).toBe(45);
    });
    expect(await screen.findByText("Service created.")).toBeInTheDocument();
  });

  it("edits services omitting immutable providerId and toggles service status", async () => {
    const captured: InternalAxiosRequestConfig[] = [];
    apiClient.defaults.adapter = async (config) => {
      captured.push(config);
      if (config.url === "/categories/manage") {
        return makeResponse(config, 200, {
          data: CATEGORIES,
          meta: { total: 2, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/providers/manage") {
        return makeResponse(config, 200, {
          data: PROVIDERS,
          meta: { total: 1, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/services/manage" && config.method === "get") {
        return makeResponse(config, 200, {
          data: SERVICES,
          meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
        });
      }
      if (config.url === "/services/svc-1" && config.method === "patch") {
        return makeResponse(config, 200, {
          ...SERVICES[0],
          name: "Morning Pro",
        });
      }
      if (
        config.url === "/services/svc-1/status" &&
        config.method === "patch"
      ) {
        return makeResponse(config, 200, {
          ...SERVICES[0],
          isActive: false,
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderCatalogPage(ROLE_PERMISSIONS.STAFF);

    expect(await screen.findByText("Morning Strength")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Edit Morning Strength" }),
    );
    expect(
      screen.getByText("Provider cannot change after creation."),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Service name"), {
      target: { value: "Morning Pro" },
    });
    await user.click(screen.getByRole("button", { name: "Save service" }));

    await waitFor(() => {
      const patchReq = captured.find(
        (req) => req.url === "/services/svc-1" && req.method === "patch",
      );
      expect(patchReq).toBeDefined();
      const body = parseBody(patchReq?.data);
      expect(body.name).toBe("Morning Pro");
      expect("providerId" in body).toBe(false);
    });
    expect(await screen.findByText("Service saved.")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Deactivate Morning Strength" }),
    );
    await waitFor(() => {
      const statusReq = captured.find(
        (req) => req.url === "/services/svc-1/status" && req.method === "patch",
      );
      expect(parseBody(statusReq?.data)).toEqual({ isActive: false });
    });
    expect(await screen.findByText("Service deactivated.")).toBeInTheDocument();
  });

  it("manages categories (sending name only) and displays API errors", async () => {
    const captured: InternalAxiosRequestConfig[] = [];
    apiClient.defaults.adapter = async (config) => {
      captured.push(config);
      if (config.url === "/categories/manage" && config.method === "get") {
        return makeResponse(config, 200, {
          data: CATEGORIES,
          meta: { total: 2, page: 1, limit: 10, totalPages: 1 },
        });
      }
      if (config.url === "/providers/manage" && config.method === "get") {
        return makeResponse(config, 200, {
          data: PROVIDERS,
          meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
        });
      }
      if (config.url === "/services/manage" && config.method === "get") {
        return makeResponse(config, 200, {
          data: SERVICES,
          meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
        });
      }
      if (config.url === "/categories" && config.method === "post") {
        throw makeHttpError(config, 409, {
          statusCode: 409,
          code: "CATEGORY_EXISTS",
          message: "Category name already exists",
          details: [],
        });
      }
      if (config.url === "/categories/cat-1" && config.method === "patch") {
        return makeResponse(config, 200, {
          ...CATEGORIES[0],
          name: "Strength",
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderCatalogPage(ROLE_PERMISSIONS.STAFF);

    await user.click(screen.getByRole("tab", { name: "Categories" }));
    expect(await screen.findByText("wellness")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "New category" }));
    fireEvent.change(screen.getByLabelText("Category name"), {
      target: { value: "Fitness" },
    });
    expect(screen.getByTestId("category-slug-preview")).toHaveTextContent(
      "fitness",
    );
    await user.click(screen.getByRole("button", { name: "Create category" }));
    const errorAlert = await screen.findByRole("alert");
    expect(errorAlert).toHaveTextContent("Category name already exists");

    await user.click(screen.getByRole("button", { name: "Edit Fitness" }));
    fireEvent.change(screen.getByLabelText("Category name"), {
      target: { value: "Strength" },
    });
    await user.click(screen.getByRole("button", { name: "Save category" }));

    await waitFor(() => {
      const patchCat = captured.find(
        (req) => req.url === "/categories/cat-1" && req.method === "patch",
      );
      expect(patchCat).toBeDefined();
      const body = parseBody(patchCat?.data);
      expect(body).toEqual({ name: "Strength" });
      expect("slug" in body).toBe(false);
    });
  });

  it("manages providers and clears optional address and phone to null", async () => {
    const captured: InternalAxiosRequestConfig[] = [];
    apiClient.defaults.adapter = async (config) => {
      captured.push(config);
      if (config.url === "/providers/manage" && config.method === "get") {
        return makeResponse(config, 200, {
          data: PROVIDERS,
          meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
        });
      }
      if (config.url === "/providers/prov-1" && config.method === "patch") {
        return makeResponse(config, 200, {
          ...PROVIDERS[0],
          address: null,
          phone: null,
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderCatalogPage(["provider:manage"]);

    expect(await screen.findByText("Central Fitness")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Edit Central Fitness" }),
    );
    const panel = screen.getByTestId("provider-editor-panel");
    fireEvent.change(within(panel).getByLabelText("Address"), {
      target: { value: "" },
    });
    fireEvent.change(within(panel).getByLabelText("Phone"), {
      target: { value: "" },
    });
    await user.click(
      within(panel).getByRole("button", { name: "Save provider" }),
    );

    await waitFor(() => {
      const patchProv = captured.find(
        (req) => req.url === "/providers/prov-1" && req.method === "patch",
      );
      expect(patchProv).toBeDefined();
      expect(parseBody(patchProv?.data)).toEqual({
        name: "Central Fitness",
        address: null,
        phone: null,
      });
    });
    expect(await screen.findByText("Provider saved.")).toBeInTheDocument();
  });

  it("manages inline service units (create, rename, toggle status, and surface duplicate unit error)", async () => {
    const captured: InternalAxiosRequestConfig[] = [];
    let currentUnits = [...SERVICES[0].serviceUnits];

    apiClient.defaults.adapter = async (config) => {
      captured.push(config);
      if (config.url === "/categories/manage") {
        return makeResponse(config, 200, {
          data: CATEGORIES,
          meta: { total: 2, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/providers/manage") {
        return makeResponse(config, 200, {
          data: PROVIDERS,
          meta: { total: 1, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/services/manage" && config.method === "get") {
        return makeResponse(config, 200, {
          data: [{ ...SERVICES[0], serviceUnits: currentUnits }],
          meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
        });
      }
      if (config.url === "/services/svc-1/units" && config.method === "post") {
        const body = parseBody(config.data);
        if (body.name === "Duplicate") {
          throw makeHttpError(config, 409, {
            statusCode: 409,
            code: "SERVICE_UNIT_ALREADY_EXISTS",
            message: "A unit with this name already exists for this service",
            details: [],
          });
        }
        const created = {
          id: "unit-2",
          serviceId: "svc-1",
          name: String(body.name),
          isActive: true,
          createdAt: "2026-12-01T00:00:00.000Z",
          updatedAt: "2026-12-01T00:00:00.000Z",
        };
        currentUnits = [...currentUnits, created];
        return makeResponse(config, 201, created);
      }
      if (
        config.url === "/services/svc-1/units/unit-1" &&
        config.method === "patch"
      ) {
        const body = parseBody(config.data);
        currentUnits = currentUnits.map((unit) =>
          unit.id === "unit-1" ? { ...unit, name: String(body.name) } : unit,
        );
        return makeResponse(config, 200, currentUnits[0]);
      }
      if (
        config.url === "/services/svc-1/units/unit-1/status" &&
        config.method === "patch"
      ) {
        const body = parseBody(config.data);
        currentUnits = currentUnits.map((unit) =>
          unit.id === "unit-1"
            ? { ...unit, isActive: Boolean(body.isActive) }
            : unit,
        );
        return makeResponse(config, 200, currentUnits[0]);
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderCatalogPage(ROLE_PERMISSIONS.STAFF);

    expect(await screen.findByText("Morning Strength")).toBeInTheDocument();
    const unitsToggle = screen.getByRole("button", { name: "Units (1)" });
    await user.click(unitsToggle);

    const unitsRow = screen.getByTestId("service-units-row-svc-1");
    expect(within(unitsRow).getByText("Default")).toBeInTheDocument();

    // Create unit
    fireEvent.change(
      within(unitsRow).getByLabelText("New unit name for Morning Strength"),
      { target: { value: "Court 1" } },
    );
    await user.click(
      within(unitsRow).getByRole("button", { name: "Add unit" }),
    );

    expect(await screen.findByText("Unit created.")).toBeInTheDocument();
    expect(
      await screen.findByRole("button", { name: "Units (2)" }),
    ).toBeInTheDocument();
    const refreshedUnitsRow = screen.getByTestId("service-units-row-svc-1");
    expect(within(refreshedUnitsRow).getByText("Court 1")).toBeInTheDocument();

    // Duplicate unit surfaces ApiErrorBanner
    fireEvent.change(
      within(refreshedUnitsRow).getByLabelText(
        "New unit name for Morning Strength",
      ),
      { target: { value: "Duplicate" } },
    );
    await user.click(
      within(refreshedUnitsRow).getByRole("button", { name: "Add unit" }),
    );
    expect(
      await within(refreshedUnitsRow).findByRole("alert"),
    ).toHaveTextContent(
      "A unit with this name already exists for this service",
    );

    // Rename unit
    await user.click(
      within(refreshedUnitsRow).getByRole("button", { name: "Rename Default" }),
    );
    fireEvent.change(
      within(refreshedUnitsRow).getByLabelText("Rename unit Default"),
      { target: { value: "Studio A" } },
    );
    await user.click(
      within(refreshedUnitsRow).getByRole("button", { name: "Save" }),
    );
    expect(await screen.findByText("Unit renamed.")).toBeInTheDocument();

    const renamedUnitsRow = await screen.findByTestId(
      "service-units-row-svc-1",
    );
    expect(within(renamedUnitsRow).getByText("Studio A")).toBeInTheDocument();

    // Toggle unit status
    await user.click(
      within(renamedUnitsRow).getByRole("button", {
        name: "Deactivate Studio A",
      }),
    );
    expect(await screen.findByText("Unit deactivated.")).toBeInTheDocument();
  });
});
