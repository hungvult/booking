import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
import { apiClient, resetAuthRefreshState } from "../../api/client";
import { createAppStore } from "../../app/store";
import { initialAuthState } from "../auth/authSlice";
import type { AuthState } from "../auth/authSlice";
import type {
  Category,
  PaginatedResponse,
  Provider as CatalogProvider,
  ServiceSummary,
} from "../catalog/catalogTypes";
import { HomePage } from "./HomePage";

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

const CATEGORIES: Category[] = [
  {
    id: "cat-fitness",
    name: "Fitness",
    slug: "fitness",
    isActive: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "cat-spa",
    name: "Wellness",
    slug: "wellness",
    isActive: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
];

const PROVIDERS: CatalogProvider[] = [
  {
    id: "prov-central",
    name: "Central Fitness",
    address: "12 Nguyen Hue, District 1",
    phone: "02838210100",
    isActive: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "prov-lotus",
    name: "Lotus Spa",
    address: "45 Le Loi, District 1",
    phone: "02838220200",
    isActive: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
];

const SERVICES: ServiceSummary[] = [
  {
    id: "svc-gym",
    providerId: "prov-central",
    categoryId: "cat-fitness",
    name: "Morning Strength",
    description: "Small-group barbell and mobility session.",
    durationMinutes: 60,
    price: 150000,
    capacity: 12,
    bookingMode: "SHARED_ONLY",
    isActive: true,
    provider: {
      id: "prov-central",
      name: "Central Fitness",
      address: "12 Nguyen Hue, District 1",
      phone: "02838210100",
      isActive: true,
    },
    category: {
      id: "cat-fitness",
      name: "Fitness",
      slug: "fitness",
      isActive: true,
    },
    serviceUnits: [
      {
        id: "unit-gym-1",
        serviceId: "svc-gym",
        name: "Default",
        isActive: true,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
    ],
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "svc-spa",
    providerId: "prov-lotus",
    categoryId: "cat-spa",
    name: "Private Herbal Steam",
    description: null,
    durationMinutes: 90,
    price: 450000,
    capacity: 4,
    bookingMode: "BOTH",
    isActive: true,
    provider: {
      id: "prov-lotus",
      name: "Lotus Spa",
      address: "45 Le Loi, District 1",
      phone: "02838220200",
      isActive: true,
    },
    category: {
      id: "cat-spa",
      name: "Wellness",
      slug: "wellness",
      isActive: true,
    },
    serviceUnits: [
      {
        id: "unit-spa-1",
        serviceId: "svc-spa",
        name: "Suite 1",
        isActive: true,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
    ],
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
];

function renderHomePage(authOverride?: Partial<AuthState>) {
  const store = createAppStore({
    bindClient: true,
    preloadedState: {
      auth: {
        ...initialAuthState,
        status: "unauthenticated",
        ...authOverride,
      },
    },
  });

  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/"]}>
        <HomePage />
      </MemoryRouter>
    </Provider>,
  );

  return store;
}

describe("HomePage storefront catalog", () => {
  const originalAdapter = apiClient.defaults.adapter;

  beforeEach(() => {
    resetAuthRefreshState();
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
    resetAuthRefreshState();
  });

  it("fetches categories, providers, and services and renders catalog cards with clean copy", async () => {
    const requestedCalls: Array<{
      url: string;
      params: Record<string, unknown>;
    }> = [];

    const adapter: AxiosAdapter = async (config) => {
      requestedCalls.push({
        url: config.url ?? "",
        params: (config.params ?? {}) as Record<string, unknown>,
      });

      if (config.url === "/categories") {
        return makeResponse(config, 200, {
          data: CATEGORIES,
          meta: { total: 2, page: 1, limit: 50, totalPages: 1 },
        } satisfies PaginatedResponse<Category>);
      }
      if (config.url === "/providers") {
        return makeResponse(config, 200, {
          data: PROVIDERS,
          meta: { total: 2, page: 1, limit: 50, totalPages: 1 },
        } satisfies PaginatedResponse<CatalogProvider>);
      }
      if (config.url === "/services") {
        return makeResponse(config, 200, {
          data: SERVICES,
          meta: { total: 2, page: 1, limit: 6, totalPages: 1 },
        } satisfies PaginatedResponse<ServiceSummary>);
      }
      throw makeHttpError(config, 404, {});
    };
    apiClient.defaults.adapter = adapter;

    renderHomePage();

    expect(
      screen.getByRole("heading", { name: "Book trusted local services" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Browse services" }),
    ).toHaveAttribute("href", "#catalog-explorer");

    expect(await screen.findByText("Morning Strength")).toBeInTheDocument();
    expect(screen.getByText("Private Herbal Steam")).toBeInTheDocument();
    expect(screen.getByText("12 Nguyen Hue, District 1")).toBeInTheDocument();
    expect(screen.getByText("150.000 ₫")).toHaveClass("tabular-nums");
    expect(screen.getByText("60 min")).toBeInTheDocument();
    expect(screen.getByText("12 seats")).toBeInTheDocument();

    const viewTimesLinks = screen.getAllByRole("link", { name: "View times" });
    expect(viewTimesLinks[0]).toHaveAttribute("href", "/services/svc-gym");
    expect(viewTimesLinks[1]).toHaveAttribute("href", "/services/svc-spa");

    expect(requestedCalls).toContainEqual({
      url: "/categories",
      params: { limit: 50 },
    });
    expect(requestedCalls).toContainEqual({
      url: "/providers",
      params: { limit: 50 },
    });
    expect(requestedCalls).toContainEqual({
      url: "/services",
      params: { page: 1, limit: 6 },
    });

    const pageText = document.body.textContent ?? "";
    expect(pageText).not.toMatch(
      /BK-PREVIEW|Wave|JWT|cookie|ledger|scope|static UI preview/i,
    );
    expect(pageText).not.toContain("→");
    expect(pageText).not.toContain("·");
  });

  it("serializes search and filters cleanly and validates min/max VND without calling /services", async () => {
    const serviceQueries: Array<Record<string, unknown>> = [];

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/categories") {
        return makeResponse(config, 200, {
          data: CATEGORIES,
          meta: { total: 2, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/providers") {
        return makeResponse(config, 200, {
          data: PROVIDERS,
          meta: { total: 2, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/services") {
        const params = (config.params ?? {}) as Record<string, unknown>;
        serviceQueries.push(params);
        return makeResponse(config, 200, {
          data: SERVICES,
          meta: { total: 2, page: 1, limit: 6, totalPages: 1 },
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderHomePage();
    await screen.findByText("Morning Strength");

    const searchInput = screen.getByLabelText("Search services");
    fireEvent.change(searchInput, { target: { value: "strength" } });
    await waitFor(() => {
      expect(serviceQueries.at(-1)).toEqual({
        search: "strength",
        page: 1,
        limit: 6,
      });
    });

    const callsAfterTrimmedSearch = serviceQueries.length;
    fireEvent.change(searchInput, { target: { value: "  strength  " } });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(serviceQueries.length).toBe(callsAfterTrimmedSearch);

    await user.selectOptions(screen.getByLabelText("Category"), "cat-fitness");
    await user.selectOptions(screen.getByLabelText("Provider"), "prov-central");
    await user.selectOptions(
      screen.getByLabelText("Booking type"),
      "SHARED_ONLY",
    );

    await waitFor(() => {
      const latest = serviceQueries.at(-1);
      expect(latest).toEqual({
        search: "strength",
        categoryId: "cat-fitness",
        providerId: "prov-central",
        bookingMode: "SHARED_ONLY",
        page: 1,
        limit: 6,
      });
      expect("keyword" in (latest ?? {})).toBe(false);
    });

    const callsBeforeInvalidPrice = serviceQueries.length;
    const minPriceInput = screen.getByLabelText("Min price (₫)");
    const maxPriceInput = screen.getByLabelText("Max price (₫)");

    fireEvent.change(minPriceInput, { target: { value: "-5000" } });
    expect(screen.getByRole("alert")).toHaveTextContent(/0 ₫/);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(serviceQueries.length).toBe(callsBeforeInvalidPrice);

    fireEvent.change(minPriceInput, { target: { value: "" } });
    fireEvent.change(maxPriceInput, { target: { value: "200000" } });
    await waitFor(() => {
      expect(serviceQueries.at(-1)).toEqual({
        search: "strength",
        categoryId: "cat-fitness",
        providerId: "prov-central",
        bookingMode: "SHARED_ONLY",
        maxPrice: 200000,
        page: 1,
        limit: 6,
      });
    });

    const callsBeforeRangeError = serviceQueries.length;
    fireEvent.change(minPriceInput, { target: { value: "500000" } });
    expect(screen.getByRole("alert")).toHaveTextContent(/exceed/i);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(serviceQueries.length).toBe(callsBeforeRangeError);

    fireEvent.change(minPriceInput, { target: { value: "100000" } });
    await waitFor(() => {
      expect(serviceQueries.length).toBe(callsBeforeRangeError + 1);
      expect(serviceQueries.at(-1)).toEqual({
        search: "strength",
        categoryId: "cat-fitness",
        providerId: "prov-central",
        bookingMode: "SHARED_ONLY",
        minPrice: 100000,
        maxPrice: 200000,
        page: 1,
        limit: 6,
      });
    });
  });

  it("supports booking type InfoTip, cancellation policy disclosure, pagination, and empty reset", async () => {
    const serviceQueries: Array<Record<string, unknown>> = [];

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/categories") {
        return makeResponse(config, 200, {
          data: CATEGORIES,
          meta: { total: 2, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/providers") {
        return makeResponse(config, 200, {
          data: PROVIDERS,
          meta: { total: 2, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/services") {
        const params = (config.params ?? {}) as Record<string, unknown>;
        serviceQueries.push(params);
        if (params.search === "none") {
          return makeResponse(config, 200, {
            data: [],
            meta: {
              total: 0,
              page: 1,
              limit: Number(params.limit ?? 6),
              totalPages: 0,
            },
          });
        }
        return makeResponse(config, 200, {
          data: [SERVICES[0]],
          meta: {
            total: 10,
            page: Number(params.page ?? 1),
            limit: Number(params.limit ?? 6),
            totalPages: 2,
          },
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderHomePage();
    await screen.findByText("Morning Strength");

    const tipButton = screen.getByRole("button", {
      name: "Booking type details",
    });
    await user.click(tipButton);
    expect(
      screen.getByRole("region", { name: "Booking type details" }),
    ).toHaveTextContent(/Shared.*Private/i);

    const policySummary = screen.getByText("Cancellation policy");
    expect(policySummary.closest("details")).not.toHaveAttribute("open");
    await user.click(policySummary);
    expect(policySummary.closest("details")).toHaveAttribute("open");

    await user.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => {
      expect(serviceQueries.at(-1)).toEqual({ page: 2, limit: 6 });
    });

    await user.selectOptions(screen.getByLabelText("Per page"), "20");
    await waitFor(() => {
      expect(serviceQueries.at(-1)).toEqual({ page: 1, limit: 20 });
    });

    fireEvent.change(screen.getByLabelText("Search services"), {
      target: { value: "none" },
    });
    expect(await screen.findByText("No matching services")).toBeInTheDocument();
    expect(screen.getByText("Page 1 of 1")).toBeInTheDocument();

    const resetButtons = screen.getAllByRole("button", {
      name: "Reset filters",
    });
    await user.click(resetButtons[resetButtons.length - 1]);

    await waitFor(() => {
      expect(screen.getByLabelText("Search services")).toHaveValue("");
      expect(screen.getByText("Morning Strength")).toBeInTheDocument();
    });
  });

  it("renders ApiErrorBanner with Retry on /services error and recovers cleanly", async () => {
    let shouldFail = true;

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/categories") {
        return makeResponse(config, 200, {
          data: CATEGORIES,
          meta: { total: 2, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/providers") {
        return makeResponse(config, 200, {
          data: PROVIDERS,
          meta: { total: 2, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/services") {
        if (shouldFail) {
          throw makeHttpError(config, 503, {
            statusCode: 503,
            code: "SERVICE_UNAVAILABLE",
            message: "Catalog temporarily unavailable",
            details: [],
          });
        }
        return makeResponse(config, 200, {
          data: SERVICES,
          meta: { total: 2, page: 1, limit: 6, totalPages: 1 },
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderHomePage();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Catalog temporarily unavailable");

    shouldFail = false;
    await user.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Morning Strength")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("ignores stale out-of-order /services responses", async () => {
    let resolveSlowFirst: ((value: AxiosResponse) => void) | null = null;
    let firstConfig: InternalAxiosRequestConfig | null = null;

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/categories") {
        return makeResponse(config, 200, {
          data: CATEGORIES,
          meta: { total: 2, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/providers") {
        return makeResponse(config, 200, {
          data: PROVIDERS,
          meta: { total: 2, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/services") {
        const params = (config.params ?? {}) as Record<string, unknown>;
        if (!params.search) {
          firstConfig = config;
          return new Promise<AxiosResponse>((resolve) => {
            resolveSlowFirst = resolve;
          });
        }
        return makeResponse(config, 200, {
          data: [SERVICES[1]],
          meta: { total: 1, page: 1, limit: 6, totalPages: 1 },
        });
      }
      throw makeHttpError(config, 404, {});
    };

    renderHomePage();

    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("Loading services...");

    fireEvent.change(screen.getByLabelText("Search services"), {
      target: { value: "steam" },
    });

    expect(await screen.findByText("Private Herbal Steam")).toBeInTheDocument();

    resolveSlowFirst!(
      makeResponse(firstConfig!, 200, {
        data: [SERVICES[0]],
        meta: { total: 1, page: 1, limit: 6, totalPages: 1 },
      }),
    );

    await waitFor(() => {
      expect(screen.getByText("Private Herbal Steam")).toBeInTheDocument();
      expect(screen.queryByText("Morning Strength")).not.toBeInTheDocument();
    });
  });
});
