import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError, AxiosHeaders } from "axios";
import type { AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { apiClient, resetAuthRefreshState } from "../../api/client";
import { createAppStore } from "../../app/store";
import { PublicLayout } from "../../components/layouts/PublicLayout";
import { LoginPage } from "../auth/LoginPage";
import { initialAuthState } from "../auth/authSlice";
import type { AuthState } from "../auth/authSlice";
import { ROLE_PERMISSIONS } from "../auth/authTypes";
import type { ServiceDetail } from "./catalogTypes";
import { ServiceDetailPage } from "./ServiceDetailPage";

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

function futureIso(hoursAhead: number): string {
  return new Date(Date.now() + hoursAhead * 60 * 60 * 1000).toISOString();
}

function makeServiceDetail(
  overrides: Partial<ServiceDetail> = {},
): ServiceDetail {
  return {
    id: "svc-1",
    providerId: "prov-1",
    categoryId: "cat-1",
    name: "Morning Strength",
    description: "Coach-led strength and mobility session.",
    durationMinutes: 60,
    price: 150000,
    capacity: 10,
    bookingMode: "SHARED_ONLY",
    isActive: true,
    provider: {
      id: "prov-1",
      name: "Central Fitness",
      address: "12 Nguyen Hue, District 1",
      phone: "02838210100",
      isActive: true,
    },
    category: {
      id: "cat-1",
      name: "Fitness",
      slug: "fitness",
      isActive: true,
    },
    upcomingSchedules: [
      {
        id: "sch-late",
        startTime: futureIso(48),
        endTime: futureIso(49),
        capacity: 10,
        bookedCount: 0,
        remainingSeats: 10,
        isActive: true,
        availability: "OPEN",
      },
      {
        id: "sch-soon",
        startTime: futureIso(6),
        endTime: futureIso(7),
        capacity: 10,
        bookedCount: 7,
        remainingSeats: 3,
        isActive: true,
        availability: "OPEN",
      },
    ],
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function LoginLocationProbe() {
  const location = useLocation();
  const state = location.state as { from?: { pathname?: string } } | null;
  return (
    <div>
      <p data-testid="login-from-path">{state?.from?.pathname ?? ""}</p>
      <LoginPage />
    </div>
  );
}

function renderServiceDetail(
  initialPath = "/services/svc-1",
  authOverride?: Partial<AuthState>,
) {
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
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route path="/" element={<div>Storefront Home</div>} />
            <Route path="/services/:id" element={<ServiceDetailPage />} />
            <Route path="/login" element={<LoginLocationProbe />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </Provider>,
  );

  return store;
}

describe("ServiceDetailPage", () => {
  const originalAdapter = apiClient.defaults.adapter;

  beforeEach(() => {
    resetAuthRefreshState();
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
    resetAuthRefreshState();
  });

  it("renders sorted slots, occupancy, 24h fee hint, InfoTip, policy disclosure, and SHARED_ONLY pricing", async () => {
    const detail = makeServiceDetail({
      upcomingSchedules: [
        {
          id: "sch-full",
          startTime: futureIso(12),
          endTime: futureIso(13),
          capacity: 10,
          bookedCount: 10,
          remainingSeats: 0,
          isActive: true,
          availability: "FULL",
        },
        {
          id: "sch-late",
          startTime: futureIso(48),
          endTime: futureIso(49),
          capacity: 10,
          bookedCount: 2,
          remainingSeats: 8,
          isActive: true,
          availability: "OPEN",
        },
        {
          id: "sch-soon",
          startTime: futureIso(6),
          endTime: futureIso(7),
          capacity: 10,
          bookedCount: 7,
          remainingSeats: 3,
          isActive: true,
          availability: "OPEN",
        },
      ],
    });

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/svc-1") {
        return makeResponse(config, 200, detail);
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderServiceDetail("/services/svc-1");

    expect(screen.getByRole("status")).toHaveTextContent(
      "Loading service details...",
    );

    expect(
      await screen.findByRole("heading", { name: "Morning Strength" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Central Fitness")).toBeInTheDocument();
    expect(screen.getByText("12 Nguyen Hue, District 1")).toBeInTheDocument();
    expect(screen.getByText("02838210100")).toBeInTheDocument();
    expect(screen.getByText("60 min")).toBeInTheDocument();
    expect(screen.getByText("10 seats")).toBeInTheDocument();

    expect(
      screen.getByRole("link", { name: "Back to services" }),
    ).toHaveAttribute("href", "/#catalog-explorer");

    const slotButtons = screen.getAllByRole("button", {
      name: /left/i,
    });
    expect(slotButtons).toHaveLength(3);
    expect(slotButtons[0]).toHaveTextContent("3 / 10 left");
    expect(slotButtons[0]).toHaveTextContent(/24h/i);
    expect(slotButtons[1]).toHaveTextContent("0 / 10 left");
    expect(slotButtons[1]).toBeDisabled();
    expect(slotButtons[2]).toHaveTextContent("8 / 10 left");

    const increaseBtn = screen.getByRole("button", {
      name: "Increase quantity",
    });
    await user.click(increaseBtn);
    await user.click(increaseBtn);
    await user.click(increaseBtn);

    const summaryPanel = screen.getByRole("complementary");
    expect(within(summaryPanel).getByText("3")).toBeInTheDocument();
    expect(within(summaryPanel).getByText("450.000 ₫")).toHaveClass(
      "tabular-nums",
    );

    await user.click(
      screen.getByRole("button", { name: "Booking mode details" }),
    );
    expect(
      screen.getByRole("region", { name: "Booking mode details" }),
    ).toHaveTextContent(/Shared/i);

    const policySummary = screen.getByText("Booking & cancellation policy");
    expect(policySummary.closest("details")).not.toHaveAttribute("open");
    await user.click(policySummary);
    expect(policySummary.closest("details")).toHaveAttribute("open");
  });

  it("enforces EXCLUSIVE_ONLY flat rate and disables non-empty slots", async () => {
    const detail = makeServiceDetail({
      id: "svc-private",
      name: "Private Studio",
      price: 800000,
      capacity: 6,
      bookingMode: "EXCLUSIVE_ONLY",
      upcomingSchedules: [
        {
          id: "sch-partial",
          startTime: futureIso(30),
          endTime: futureIso(31),
          capacity: 6,
          bookedCount: 1,
          remainingSeats: 5,
          isActive: true,
          availability: "OPEN",
        },
        {
          id: "sch-empty",
          startTime: futureIso(48),
          endTime: futureIso(49),
          capacity: 6,
          bookedCount: 0,
          remainingSeats: 6,
          isActive: true,
          availability: "OPEN",
        },
      ],
    });

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/svc-private") {
        return makeResponse(config, 200, detail);
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderServiceDetail("/services/svc-private");

    expect(
      await screen.findByRole("heading", { name: "Private Studio" }),
    ).toBeInTheDocument();

    const slotButtons = screen.getAllByRole("button", { name: /left/i });
    expect(slotButtons[0]).toBeDisabled();
    expect(slotButtons[0]).toHaveTextContent("Requires empty slot");
    expect(slotButtons[1]).toBeEnabled();
    expect(slotButtons[1]).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Increase quantity" }));
    await user.click(screen.getByRole("button", { name: "Increase quantity" }));
    expect(screen.getByLabelText("Party size")).toHaveValue(3);

    const summaryPanel = screen.getByRole("complementary");
    expect(
      within(summaryPanel).getByText("6 (entire slot)"),
    ).toBeInTheDocument();
    expect(within(summaryPanel).getByText("800.000 ₫")).toBeInTheDocument();
  });

  it("supports BOTH buyout priced by schedule.capacity and blocks buyout when bookedCount > 0", async () => {
    const detail = makeServiceDetail({
      id: "svc-both",
      name: "Spa Suite",
      price: 300000,
      capacity: 4,
      bookingMode: "BOTH",
      upcomingSchedules: [
        {
          id: "sch-empty-override",
          startTime: futureIso(30),
          endTime: futureIso(31),
          capacity: 6,
          bookedCount: 0,
          remainingSeats: 6,
          isActive: true,
          availability: "OPEN",
        },
        {
          id: "sch-partial",
          startTime: futureIso(48),
          endTime: futureIso(49),
          capacity: 6,
          bookedCount: 2,
          remainingSeats: 4,
          isActive: true,
          availability: "OPEN",
        },
      ],
    });

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/svc-both") {
        return makeResponse(config, 200, detail);
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderServiceDetail("/services/svc-both");

    expect(
      await screen.findByRole("heading", { name: "Spa Suite" }),
    ).toBeInTheDocument();

    const summaryPanel = screen.getByRole("complementary");
    expect(within(summaryPanel).getByText("300.000 ₫")).toBeInTheDocument();

    const buyoutCheckbox = screen.getByRole("checkbox", {
      name: "Book entire slot",
    });
    expect(buyoutCheckbox).toBeEnabled();
    await user.click(buyoutCheckbox);

    expect(
      within(summaryPanel).getByText("6 (entire slot)"),
    ).toBeInTheDocument();
    expect(within(summaryPanel).getByText("1.800.000 ₫")).toBeInTheDocument();

    const slotButtons = screen.getAllByRole("button", { name: /left/i });
    await user.click(slotButtons[1]);

    expect(
      screen.getByRole("checkbox", { name: "Book entire slot" }),
    ).toBeDisabled();
    expect(within(summaryPanel).getByText("300.000 ₫")).toBeInTheDocument();
  });

  it("redirects logged-out users to /login with state.from and shows clean notice when signed in", async () => {
    const detail = makeServiceDetail();
    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/svc-1") {
        return makeResponse(config, 200, detail);
      }
      if (config.url === "/auth/login") {
        return makeResponse(config, 200, {
          user: {
            id: "u-cust",
            email: "customer@booking.local",
            fullName: "Sample Customer",
            role: "CUSTOMER",
            permissions: [...ROLE_PERMISSIONS.CUSTOMER],
          },
          accessToken: "cust-token",
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderServiceDetail("/services/svc-1");

    expect(
      await screen.findByRole("heading", { name: "Morning Strength" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Sign in to book" }));

    expect(await screen.findByTestId("login-from-path")).toHaveTextContent(
      "/services/svc-1",
    );

    await user.type(
      screen.getByLabelText("Email address"),
      "customer@booking.local",
    );
    await user.type(screen.getByLabelText("Password"), "Password123!");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(
      await screen.findByText("Online booking opens soon"),
    ).toBeInTheDocument();

    const pageText = document.body.textContent ?? "";
    expect(pageText).not.toMatch(
      /BK-PREVIEW|Wave|JWT|cookie|ledger|scope|static UI preview/i,
    );
    expect(pageText).not.toContain("→");
    expect(pageText).not.toContain("·");
  });

  it("handles 404 SERVICE_NOT_FOUND cleanly", async () => {
    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/missing") {
        throw makeHttpError(config, 404, {
          statusCode: 404,
          code: "SERVICE_NOT_FOUND",
          message: "Service not found",
          details: [],
        });
      }
      throw makeHttpError(config, 404, {});
    };

    renderServiceDetail("/services/missing");

    expect(
      await screen.findByRole("heading", { name: "Service not found" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to services" }),
    ).toHaveAttribute("href", "/#catalog-explorer");
  });

  it("retries cleanly after a network failure", async () => {
    let attempt = 0;

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/svc-1") {
        attempt += 1;
        if (attempt === 1) {
          throw new AxiosError("Network Error", "ERR_NETWORK", config);
        }
        return makeResponse(config, 200, makeServiceDetail());
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderServiceDetail("/services/svc-1");
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Unable to connect/);
    });

    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(
      await screen.findByRole("heading", { name: "Morning Strength" }),
    ).toBeInTheDocument();
  });

  it("locks slots and hides booking controls when service, provider, or category is inactive", async () => {
    const inactiveProviderDetail = makeServiceDetail({
      isActive: true,
      provider: {
        id: "prov-1",
        name: "Central Fitness",
        address: "12 Nguyen Hue, District 1",
        phone: "02838210100",
        isActive: false,
      },
    });

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/svc-1") {
        return makeResponse(config, 200, inactiveProviderDetail);
      }
      throw makeHttpError(config, 404, {});
    };

    renderServiceDetail("/services/svc-1");

    expect(
      await screen.findByRole("heading", { name: "Morning Strength" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Inactive")).toBeInTheDocument();
    expect(
      screen.getAllByText("Service currently unavailable.").length,
    ).toBeGreaterThanOrEqual(1);

    const slotButtons = screen.getAllByRole("button", { name: /left/i });
    for (const button of slotButtons) {
      expect(button).toBeDisabled();
      expect(button).toHaveAttribute("aria-pressed", "false");
    }

    expect(screen.queryByRole("link", { name: "Sign in to book" })).toBeNull();
    expect(screen.queryByLabelText("Seats")).toBeNull();
  });
});
