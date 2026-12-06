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
import type { BookingSummary } from "../bookings/bookingTypes";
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

function parseBody(data: unknown): Record<string, unknown> {
  if (typeof data === "string") {
    return JSON.parse(data) as Record<string, unknown>;
  }
  return (data ?? {}) as Record<string, unknown>;
}

function makeBookingSummary(
  overrides: Partial<BookingSummary> = {},
): BookingSummary {
  return {
    id: "bkg-1",
    customerId: "u-cust",
    scheduleId: "sch-soon",
    processedById: null,
    cancelledById: null,
    quantity: 2,
    isExclusive: false,
    reservedSeats: 2,
    status: "PENDING",
    unitPrice: 150000,
    totalPrice: 300000,
    cancellationFee: 0,
    bookedAt: "2027-01-10T08:00:00.000Z",
    cancelledAt: null,
    createdAt: "2027-01-10T08:00:00.000Z",
    updatedAt: "2027-01-10T08:00:00.000Z",
    customer: {
      id: "u-cust",
      email: "customer@booking.local",
      fullName: "Sample Customer",
    },
    schedule: {
      id: "sch-soon",
      serviceId: "svc-1",
      startTime: futureIso(6),
      endTime: futureIso(7),
      capacity: 10,
      bookedCount: 9,
      isActive: true,
      service: {
        id: "svc-1",
        name: "Morning Strength",
        durationMinutes: 60,
        price: 150000,
        bookingMode: "SHARED_ONLY",
        isActive: true,
        provider: {
          id: "prov-1",
          name: "Central Fitness",
          isActive: true,
        },
        category: {
          id: "cat-1",
          name: "Fitness",
          slug: "fitness",
          isActive: true,
        },
      },
    },
    ...overrides,
  };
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

  it("redirects logged-out users to /login with state.from and shows Book now when signed in as customer", async () => {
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
      await screen.findByRole("button", { name: "Book now" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/opens soon/i)).toBeNull();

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

  it("submits shared booking, guards double submit, refreshes slots, and shows receipt with View my bookings", async () => {
    let serviceFetchCount = 0;
    let bookingPostCount = 0;
    let postedBody: Record<string, unknown> | null = null;
    let resolveBooking!: (value: AxiosResponse<BookingSummary>) => void;

    const initialDetail = makeServiceDetail();
    const updatedDetail = makeServiceDetail({
      upcomingSchedules: [
        initialDetail.upcomingSchedules[0],
        {
          ...initialDetail.upcomingSchedules[1],
          bookedCount: 10,
          remainingSeats: 0,
          availability: "FULL",
        },
      ],
    });

    apiClient.defaults.adapter = (config) => {
      if (config.url === "/services/svc-1") {
        serviceFetchCount += 1;
        return Promise.resolve(
          makeResponse(
            config,
            200,
            serviceFetchCount === 1 ? initialDetail : updatedDetail,
          ),
        );
      }
      if (config.url === "/bookings" && config.method === "post") {
        bookingPostCount += 1;
        postedBody = parseBody(config.data);
        return new Promise((resolve) => {
          resolveBooking = (res) => resolve({ ...res, config });
        });
      }
      return Promise.reject(makeHttpError(config, 404, {}));
    };

    const user = userEvent.setup();
    renderServiceDetail("/services/svc-1", {
      status: "authenticated",
      accessToken: "cust-token",
      user: {
        id: "u-cust",
        email: "customer@booking.local",
        fullName: "Sample Customer",
        role: "CUSTOMER",
        permissions: [...ROLE_PERMISSIONS.CUSTOMER],
      },
    });

    expect(
      await screen.findByRole("heading", { name: "Morning Strength" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Increase quantity" }));
    await user.click(screen.getByRole("button", { name: "Increase quantity" }));

    const bookBtn = screen.getByRole("button", { name: "Book now" });
    await user.click(bookBtn);

    const pendingBtn = screen.getByRole("button", { name: "Booking..." });
    expect(pendingBtn).toBeDisabled();
    await user.click(pendingBtn);
    expect(bookingPostCount).toBe(1);
    expect(postedBody).toEqual({
      scheduleId: "sch-soon",
      quantity: 3,
      isExclusive: false,
    });

    resolveBooking(
      makeResponse(
        { headers: new AxiosHeaders() } as InternalAxiosRequestConfig,
        201,
        makeBookingSummary({
          quantity: 3,
          reservedSeats: 3,
          totalPrice: 450000,
          status: "PENDING",
        }),
      ),
    );

    const receipt = await screen.findByRole("status");
    expect(within(receipt).getByText("Pending")).toBeInTheDocument();
    expect(within(receipt).getByText("3")).toBeInTheDocument();
    expect(within(receipt).getByText("450.000 ₫")).toBeInTheDocument();
    expect(
      within(receipt).getByRole("link", { name: "View my bookings" }),
    ).toHaveAttribute("href", "/customer/bookings");

    await waitFor(() => {
      expect(serviceFetchCount).toBe(2);
    });
    expect(screen.getByText("0 / 10 left")).toBeInTheDocument();
  });

  it("sends isExclusive: true for EXCLUSIVE_ONLY and BOTH buyout bookings", async () => {
    const postedPayloads: Array<Record<string, unknown>> = [];

    const exclusiveDetail = makeServiceDetail({
      id: "svc-private",
      name: "Private Studio",
      price: 800000,
      capacity: 6,
      bookingMode: "EXCLUSIVE_ONLY",
      upcomingSchedules: [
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

    const bothDetail = makeServiceDetail({
      id: "svc-both",
      name: "Spa Suite",
      price: 300000,
      capacity: 4,
      bookingMode: "BOTH",
      upcomingSchedules: [
        {
          id: "sch-both-empty",
          startTime: futureIso(48),
          endTime: futureIso(49),
          capacity: 4,
          bookedCount: 0,
          remainingSeats: 4,
          isActive: true,
          availability: "OPEN",
        },
      ],
    });

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/svc-private") {
        return makeResponse(config, 200, exclusiveDetail);
      }
      if (config.url === "/services/svc-both") {
        return makeResponse(config, 200, bothDetail);
      }
      if (config.url === "/bookings" && config.method === "post") {
        const body = parseBody(config.data);
        postedPayloads.push(body);
        return makeResponse(
          config,
          201,
          makeBookingSummary({
            scheduleId: String(body.scheduleId),
            quantity: Number(body.quantity),
            isExclusive: Boolean(body.isExclusive),
            reservedSeats: 6,
            totalPrice: 800000,
          }),
        );
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderServiceDetail("/services/svc-private", {
      status: "authenticated",
      accessToken: "cust-token",
      user: {
        id: "u-cust",
        email: "customer@booking.local",
        fullName: "Sample Customer",
        role: "CUSTOMER",
        permissions: ["booking:create"],
      },
    });

    expect(
      await screen.findByRole("heading", { name: "Private Studio" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Increase quantity" }));
    await user.click(screen.getByRole("button", { name: "Book now" }));

    const receipt = await screen.findByRole("status");
    expect(within(receipt).getByText("6 (entire slot)")).toBeInTheDocument();
    expect(
      within(receipt).queryByRole("link", { name: "View my bookings" }),
    ).toBeNull();
    expect(postedPayloads[0]).toEqual({
      scheduleId: "sch-empty",
      quantity: 2,
      isExclusive: true,
    });

    renderServiceDetail("/services/svc-both", {
      status: "authenticated",
      accessToken: "cust-token",
      user: {
        id: "u-cust",
        email: "customer@booking.local",
        fullName: "Sample Customer",
        role: "CUSTOMER",
        permissions: ["booking:create"],
      },
    });

    expect(
      await screen.findByRole("heading", { name: "Spa Suite" }),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("checkbox", { name: "Book entire slot" }),
    );
    await user.click(screen.getAllByRole("button", { name: "Book now" })[1]);

    await waitFor(() => {
      expect(postedPayloads).toHaveLength(2);
    });
    expect(postedPayloads[1]).toEqual({
      scheduleId: "sch-both-empty",
      quantity: 1,
      isExclusive: true,
    });
  });

  it("shows role restriction notice without submit button for staff or admin accounts", async () => {
    const fullDetail = makeServiceDetail({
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
      ],
    });
    const openDetail = makeServiceDetail();

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/svc-1") {
        return makeResponse(config, 200, openDetail);
      }
      if (config.url === "/services/svc-full") {
        return makeResponse(config, 200, fullDetail);
      }
      throw makeHttpError(config, 404, {});
    };

    renderServiceDetail("/services/svc-1", {
      status: "authenticated",
      accessToken: "staff-token",
      user: {
        id: "u-staff",
        email: "staff@booking.local",
        fullName: "Staff Operator",
        role: "STAFF",
        permissions: [...ROLE_PERMISSIONS.STAFF],
      },
    });

    expect(
      await screen.findByText("Booking unavailable for this account."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Book now" })).toBeNull();
    expect(screen.queryByText(/opens soon/i)).toBeNull();

    renderServiceDetail("/services/svc-full", {
      status: "authenticated",
      accessToken: "admin-token",
      user: {
        id: "u-admin",
        email: "admin@booking.local",
        fullName: "Admin User",
        role: "ADMIN",
        permissions: [...ROLE_PERMISSIONS.ADMIN],
      },
    });

    await waitFor(() => {
      expect(
        screen.getAllByText("Booking unavailable for this account."),
      ).toHaveLength(2);
    });
    expect(screen.queryByRole("button", { name: "Book now" })).toBeNull();
    expect(screen.queryByText(/opens soon/i)).toBeNull();
  });

  it("surfaces ApiErrorBanner and refreshes slots on 409 conflict or stale schedule errors", async () => {
    let serviceFetchCount = 0;
    const initialDetail = makeServiceDetail();
    const refreshedDetail = makeServiceDetail({
      upcomingSchedules: [
        initialDetail.upcomingSchedules[0],
        {
          ...initialDetail.upcomingSchedules[1],
          bookedCount: 10,
          remainingSeats: 0,
          availability: "FULL",
        },
      ],
    });

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/svc-1") {
        serviceFetchCount += 1;
        return makeResponse(
          config,
          200,
          serviceFetchCount === 1 ? initialDetail : refreshedDetail,
        );
      }
      if (config.url === "/bookings" && config.method === "post") {
        throw makeHttpError(config, 409, {
          statusCode: 409,
          code: "INSUFFICIENT_CAPACITY",
          message: "Schedule does not have enough remaining capacity",
          details: [],
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderServiceDetail("/services/svc-1", {
      status: "authenticated",
      accessToken: "cust-token",
      user: {
        id: "u-cust",
        email: "customer@booking.local",
        fullName: "Sample Customer",
        role: "CUSTOMER",
        permissions: [...ROLE_PERMISSIONS.CUSTOMER],
      },
    });

    expect(
      await screen.findByRole("heading", { name: "Morning Strength" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Book now" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Schedule does not have enough remaining capacity",
    );
    await waitFor(() => {
      expect(serviceFetchCount).toBe(2);
    });
    expect(screen.getByText("0 / 10 left")).toBeInTheDocument();
  });

  it("refreshes slots on 400 INACTIVE_SCHEDULE without extra refresh on 500 errors", async () => {
    let serviceFetchCount = 0;
    let bookingAttempt = 0;

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/svc-1") {
        serviceFetchCount += 1;
        return makeResponse(config, 200, makeServiceDetail());
      }
      if (config.url === "/bookings" && config.method === "post") {
        bookingAttempt += 1;
        if (bookingAttempt === 1) {
          throw makeHttpError(config, 400, {
            statusCode: 400,
            code: "INACTIVE_SCHEDULE",
            message: "Schedule is no longer active",
            details: [],
          });
        }
        throw makeHttpError(config, 500, {
          statusCode: 500,
          code: "INTERNAL_ERROR",
          message: "Unexpected server error",
          details: [],
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderServiceDetail("/services/svc-1", {
      status: "authenticated",
      accessToken: "cust-token",
      user: {
        id: "u-cust",
        email: "customer@booking.local",
        fullName: "Sample Customer",
        role: "CUSTOMER",
        permissions: [...ROLE_PERMISSIONS.CUSTOMER],
      },
    });

    expect(
      await screen.findByRole("heading", { name: "Morning Strength" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Book now" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Schedule is no longer active",
    );
    await waitFor(() => {
      expect(serviceFetchCount).toBe(2);
    });

    await user.click(screen.getByRole("button", { name: "Book now" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unexpected server error",
    );
    expect(serviceFetchCount).toBe(2);
  });
});
