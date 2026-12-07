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
import type {
  BatchBookingResponse,
  BookingSummary,
} from "../bookings/bookingTypes";
import type {
  ServiceAvailabilityResponse,
  ServiceDetail,
  ServiceUpcomingSchedule,
} from "./catalogTypes";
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

function futureDayTimeIso(daysAhead: number, hour: number, minute = 0): string {
  const base = new Date();
  base.setDate(base.getDate() + daysAhead);
  base.setHours(hour, minute, 0, 0);
  return base.toISOString();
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
      serviceUnitId: "unit-1",
      serviceId: "svc-1",
      startTime: futureDayTimeIso(0, 23, 0),
      endTime: futureDayTimeIso(0, 23, 45),
      capacity: 10,
      bookedCount: 9,
      isActive: true,
      serviceUnit: {
        id: "unit-1",
        name: "Court 1",
        isActive: true,
      },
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
    serviceUnits: [
      {
        id: "unit-1",
        serviceId: "svc-1",
        name: "Court 1",
        isActive: true,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
      {
        id: "unit-2",
        serviceId: "svc-1",
        name: "Court 2",
        isActive: true,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
    ],
    upcomingSchedules: [],
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeAvailability(
  detail: ServiceDetail,
  slots: ServiceUpcomingSchedule[],
): ServiceAvailabilityResponse {
  return {
    serviceId: detail.id,
    serviceUnits: detail.serviceUnits
      .filter((u) => u.isActive)
      .map((u) => ({ id: u.id, name: u.name, isActive: u.isActive })),
    slots,
  };
}

function makeDefaultSlots(): ServiceUpcomingSchedule[] {
  return [
    {
      id: "sch-soon",
      serviceUnitId: "unit-1",
      startTime: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
      endTime: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
      capacity: 10,
      bookedCount: 7,
      remainingSeats: 3,
      isActive: true,
      availability: "OPEN",
    },
    {
      id: "sch-late",
      serviceUnitId: "unit-2",
      startTime: futureDayTimeIso(2, 9, 0),
      endTime: futureDayTimeIso(2, 10, 0),
      capacity: 10,
      bookedCount: 0,
      remainingSeats: 10,
      isActive: true,
      availability: "OPEN",
    },
  ];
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

  it("renders 7-day strip, ServiceUnit x period matrix, empty initial tray, SHARED_ONLY selection, and footer 24h warning", async () => {
    const detail = makeServiceDetail();
    const soonStart = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
    const soonEnd = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
    const soonDayIndex =
      new Date(soonStart).getDate() === new Date().getDate() ? 0 : 1;

    const slots: ServiceUpcomingSchedule[] = [
      {
        id: "sch-full",
        serviceUnitId: "unit-1",
        startTime: futureDayTimeIso(soonDayIndex, 10, 0),
        endTime: futureDayTimeIso(soonDayIndex, 11, 0),
        capacity: 10,
        bookedCount: 10,
        remainingSeats: 0,
        isActive: true,
        availability: "FULL",
      },
      {
        id: "sch-soon",
        serviceUnitId: "unit-1",
        startTime: soonStart,
        endTime: soonEnd,
        capacity: 10,
        bookedCount: 7,
        remainingSeats: 3,
        isActive: true,
        availability: "OPEN",
      },
      {
        id: "sch-unit2",
        serviceUnitId: "unit-2",
        startTime: futureDayTimeIso(2, 18, 30),
        endTime: futureDayTimeIso(2, 19, 30),
        capacity: 10,
        bookedCount: 2,
        remainingSeats: 8,
        isActive: true,
        availability: "OPEN",
      },
    ];

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/svc-1") {
        return makeResponse(config, 200, detail);
      }
      if (config.url === "/services/svc-1/availability") {
        return makeResponse(config, 200, makeAvailability(detail, slots));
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

    // 7-day strip & units matrix
    expect(screen.getAllByRole("tab")).toHaveLength(7);
    expect(screen.getByText("Court 1")).toBeInTheDocument();
    expect(screen.getByText("Court 2")).toBeInTheDocument();

    // Starts with empty selection
    const tray = screen.getByTestId("batch-summary-tray");
    expect(
      within(tray).getByText("Select one or more time slots to book."),
    ).toBeInTheDocument();

    const slotButtons = screen.getAllByRole("button", { name: /left/i });
    const soonChip = slotButtons.find((btn) =>
      btn.textContent?.includes("3 / 10 left"),
    );
    expect(soonChip).toBeDefined();
    expect(soonChip).toHaveAttribute("aria-pressed", "false");
    // Zero inline < 24h warning inside individual chips
    expect(soonChip?.textContent).not.toMatch(/24h|24 hours|50%/i);

    await user.click(soonChip as HTMLElement);
    expect(soonChip).toHaveAttribute("aria-pressed", "true");

    // 24h fee warning appears in tray footer
    expect(
      within(tray).getByText(/1 selected slot starts within 24 hours/i),
    ).toBeInTheDocument();

    // Increase quantity to 3 (max)
    const increaseBtn = within(tray).getByRole("button", {
      name: /Increase quantity/i,
    });
    await user.click(increaseBtn);
    await user.click(increaseBtn);
    expect(within(tray).getByTestId("batch-total-amount")).toHaveTextContent(
      "450.000 ₫",
    );
    expect(within(tray).getByTestId("batch-total-amount")).toHaveClass(
      "tabular-nums",
    );

    // Collapsing and expanding tray keeps selection intact
    const toggleBtn = within(tray).getByRole("button", {
      name: /1 slot selected/i,
    });
    expect(toggleBtn).toHaveAttribute("aria-expanded", "true");
    await user.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute("aria-expanded", "false");
    expect(within(tray).queryByTestId("tray-item-sch-soon")).toBeNull();
    await user.click(toggleBtn);
    expect(within(tray).getByTestId("tray-item-sch-soon")).toBeInTheDocument();

    // Remove item from tray
    await user.click(within(tray).getByRole("button", { name: /Remove/i }));
    expect(
      within(tray).getByText("Select one or more time slots to book."),
    ).toBeInTheDocument();
    expect(soonChip).toHaveAttribute("aria-pressed", "false");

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
    });
    const slots: ServiceUpcomingSchedule[] = [
      {
        id: "sch-partial",
        serviceUnitId: "unit-1",
        startTime: futureDayTimeIso(1, 9, 0),
        endTime: futureDayTimeIso(1, 10, 0),
        capacity: 6,
        bookedCount: 1,
        remainingSeats: 5,
        isActive: true,
        availability: "OPEN",
      },
      {
        id: "sch-empty",
        serviceUnitId: "unit-1",
        startTime: futureDayTimeIso(1, 14, 0),
        endTime: futureDayTimeIso(1, 15, 0),
        capacity: 6,
        bookedCount: 0,
        remainingSeats: 6,
        isActive: true,
        availability: "OPEN",
      },
    ];

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/svc-private") {
        return makeResponse(config, 200, detail);
      }
      if (config.url === "/services/svc-private/availability") {
        return makeResponse(config, 200, makeAvailability(detail, slots));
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

    await user.click(slotButtons[1]);
    expect(slotButtons[1]).toHaveAttribute("aria-pressed", "true");

    const tray = screen.getByTestId("batch-summary-tray");
    await user.click(
      within(tray).getByRole("button", { name: /Increase quantity/i }),
    );
    await user.click(
      within(tray).getByRole("button", { name: /Increase quantity/i }),
    );
    expect(within(tray).getByLabelText(/Party size/i)).toHaveValue(3);
    expect(within(tray).getByTestId("batch-total-amount")).toHaveTextContent(
      "800.000 ₫",
    );
  });

  it("supports BOTH buyout per slot priced by schedule.capacity and disables buyout when bookedCount > 0", async () => {
    const detail = makeServiceDetail({
      id: "svc-both",
      name: "Spa Suite",
      price: 300000,
      capacity: 4,
      bookingMode: "BOTH",
    });
    const slots: ServiceUpcomingSchedule[] = [
      {
        id: "sch-empty-override",
        serviceUnitId: "unit-1",
        startTime: futureDayTimeIso(1, 10, 0),
        endTime: futureDayTimeIso(1, 11, 0),
        capacity: 6,
        bookedCount: 0,
        remainingSeats: 6,
        isActive: true,
        availability: "OPEN",
      },
      {
        id: "sch-partial",
        serviceUnitId: "unit-1",
        startTime: futureDayTimeIso(1, 15, 0),
        endTime: futureDayTimeIso(1, 16, 0),
        capacity: 6,
        bookedCount: 2,
        remainingSeats: 4,
        isActive: true,
        availability: "OPEN",
      },
    ];

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/svc-both") {
        return makeResponse(config, 200, detail);
      }
      if (config.url === "/services/svc-both/availability") {
        return makeResponse(config, 200, makeAvailability(detail, slots));
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderServiceDetail("/services/svc-both");

    expect(
      await screen.findByRole("heading", { name: "Spa Suite" }),
    ).toBeInTheDocument();

    const slotButtons = screen.getAllByRole("button", { name: /left/i });
    await user.click(slotButtons[0]);
    await user.click(slotButtons[1]);

    const itemEmpty = screen.getByTestId("tray-item-sch-empty-override");
    const itemPartial = screen.getByTestId("tray-item-sch-partial");

    const buyoutEmpty = within(itemEmpty).getByRole("checkbox", {
      name: "Book entire slot",
    });
    const buyoutPartial = within(itemPartial).getByRole("checkbox", {
      name: "Book entire slot",
    });

    expect(buyoutEmpty).toBeEnabled();
    expect(buyoutPartial).toBeDisabled();

    await user.click(buyoutEmpty);

    const tray = screen.getByTestId("batch-summary-tray");
    // 6 * 300k + 1 * 300k = 2.100.000 ₫
    expect(within(tray).getByText("2.100.000 ₫")).toBeInTheDocument();
  });

  it("shifts 7-day availability windows with Previous/Next 7 days and disables Previous at week 0", async () => {
    const detail = makeServiceDetail();
    const availRequests: Array<{ from?: string; to?: string }> = [];

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/svc-1") {
        return makeResponse(config, 200, detail);
      }
      if (config.url === "/services/svc-1/availability") {
        availRequests.push(
          (config.params ?? {}) as { from?: string; to?: string },
        );
        return makeResponse(
          config,
          200,
          makeAvailability(detail, makeDefaultSlots()),
        );
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderServiceDetail("/services/svc-1");

    expect(
      await screen.findByRole("heading", { name: "Morning Strength" }),
    ).toBeInTheDocument();

    const prevBtn = screen.getByRole("button", { name: "Previous 7 days" });
    const nextBtn = screen.getByRole("button", { name: "Next 7 days" });
    expect(prevBtn).toBeDisabled();
    expect(nextBtn).toBeEnabled();
    expect(availRequests).toHaveLength(1);

    await user.click(nextBtn);
    await waitFor(() => {
      expect(availRequests).toHaveLength(2);
    });
    expect(Date.parse(availRequests[1].from ?? "")).toBeGreaterThan(
      Date.parse(availRequests[0].from ?? ""),
    );
    expect(prevBtn).toBeEnabled();

    await user.click(prevBtn);
    await waitFor(() => {
      expect(availRequests).toHaveLength(3);
    });
    expect(prevBtn).toBeDisabled();
  });

  it("redirects logged-out users to /login with state.from and shows Book selected when signed in as customer", async () => {
    const detail = makeServiceDetail();
    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/svc-1") {
        return makeResponse(config, 200, detail);
      }
      if (config.url === "/services/svc-1/availability") {
        return makeResponse(
          config,
          200,
          makeAvailability(detail, makeDefaultSlots()),
        );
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
      await screen.findByRole("button", { name: "Book selected" }),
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
    const detail = makeServiceDetail();

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/svc-1") {
        attempt += 1;
        if (attempt === 1) {
          throw new AxiosError("Network Error", "ERR_NETWORK", config);
        }
        return makeResponse(config, 200, detail);
      }
      if (config.url === "/services/svc-1/availability") {
        return makeResponse(
          config,
          200,
          makeAvailability(detail, makeDefaultSlots()),
        );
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
      if (config.url === "/services/svc-1/availability") {
        return makeResponse(
          config,
          200,
          makeAvailability(inactiveProviderDetail, makeDefaultSlots()),
        );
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
  });

  it("submits multi-slot batch via POST /bookings/batch, guards double submit, refreshes availability, and shows receipt", async () => {
    let availabilityFetchCount = 0;
    let batchPostCount = 0;
    let postedBody: Record<string, unknown> | null = null;
    let resolveBatch!: (value: AxiosResponse<BatchBookingResponse>) => void;

    const detail = makeServiceDetail();
    const slot1: ServiceUpcomingSchedule = {
      id: "sch-u1",
      serviceUnitId: "unit-1",
      startTime: futureDayTimeIso(1, 9, 0),
      endTime: futureDayTimeIso(1, 10, 0),
      capacity: 10,
      bookedCount: 0,
      remainingSeats: 10,
      isActive: true,
      availability: "OPEN",
    };
    const slot2: ServiceUpcomingSchedule = {
      id: "sch-u2",
      serviceUnitId: "unit-2",
      startTime: futureDayTimeIso(1, 14, 0),
      endTime: futureDayTimeIso(1, 15, 0),
      capacity: 10,
      bookedCount: 2,
      remainingSeats: 8,
      isActive: true,
      availability: "OPEN",
    };

    const initialAvail = makeAvailability(detail, [slot1, slot2]);
    const refreshedAvail = makeAvailability(detail, [
      { ...slot1, bookedCount: 3, remainingSeats: 7 },
      { ...slot2, bookedCount: 3, remainingSeats: 7 },
    ]);

    apiClient.defaults.adapter = (config) => {
      if (config.url === "/services/svc-1") {
        return Promise.resolve(makeResponse(config, 200, detail));
      }
      if (config.url === "/services/svc-1/availability") {
        availabilityFetchCount += 1;
        return Promise.resolve(
          makeResponse(
            config,
            200,
            availabilityFetchCount === 1 ? initialAvail : refreshedAvail,
          ),
        );
      }
      if (config.url === "/bookings/batch" && config.method === "post") {
        batchPostCount += 1;
        postedBody = parseBody(config.data);
        return new Promise((resolve) => {
          resolveBatch = (res) => resolve({ ...res, config });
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

    const slotButtons = screen.getAllByRole("button", { name: /left/i });
    await user.click(slotButtons[0]);
    await user.click(slotButtons[1]);

    const item1 = screen.getByTestId("tray-item-sch-u1");
    const inc1 = within(item1).getByRole("button", {
      name: /Increase quantity/i,
    });
    await user.click(inc1);
    await user.click(inc1);

    const bookBtn = screen.getByRole("button", { name: "Book selected" });
    await user.click(bookBtn);

    const pendingBtn = screen.getByRole("button", { name: "Booking..." });
    expect(pendingBtn).toBeDisabled();
    await user.click(pendingBtn);
    expect(batchPostCount).toBe(1);
    expect(postedBody).toEqual({
      items: [
        { scheduleId: "sch-u1", quantity: 3, isExclusive: false },
        { scheduleId: "sch-u2", quantity: 1, isExclusive: false },
      ],
    });

    resolveBatch(
      makeResponse(
        { headers: new AxiosHeaders() } as InternalAxiosRequestConfig,
        201,
        {
          bookings: [
            makeBookingSummary({
              id: "bkg-1",
              scheduleId: "sch-u1",
              quantity: 3,
              reservedSeats: 3,
              totalPrice: 450000,
            }),
            makeBookingSummary({
              id: "bkg-2",
              scheduleId: "sch-u2",
              quantity: 1,
              reservedSeats: 1,
              totalPrice: 150000,
            }),
          ],
          totalAmount: 600000,
        },
      ),
    );

    const receipt = await screen.findByRole("status");
    expect(within(receipt).getByText(/2 slots/i)).toBeInTheDocument();
    expect(within(receipt).getByText("600.000 ₫")).toBeInTheDocument();
    expect(
      within(receipt).getByRole("link", { name: "View my bookings" }),
    ).toHaveAttribute("href", "/customer/bookings");

    await waitFor(() => {
      expect(availabilityFetchCount).toBe(2);
    });
  });

  it("hides View my bookings without booking:read_own and shows role notice for staff/admin", async () => {
    const detail = makeServiceDetail();
    const slots = [
      {
        id: "sch-only",
        serviceUnitId: "unit-1",
        startTime: futureDayTimeIso(1, 10, 0),
        endTime: futureDayTimeIso(1, 11, 0),
        capacity: 6,
        bookedCount: 0,
        remainingSeats: 6,
        isActive: true,
        availability: "OPEN" as const,
      },
    ];

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/svc-1") {
        return makeResponse(config, 200, detail);
      }
      if (config.url === "/services/svc-1/availability") {
        return makeResponse(config, 200, makeAvailability(detail, slots));
      }
      if (config.url === "/bookings/batch" && config.method === "post") {
        return makeResponse(config, 201, {
          bookings: [makeBookingSummary({ scheduleId: "sch-only" })],
          totalAmount: 150000,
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
        permissions: ["booking:create"],
      },
    });

    await screen.findByRole("heading", { name: "Morning Strength" });
    await user.click(screen.getByRole("button", { name: /left/i }));
    await user.click(screen.getByRole("button", { name: "Book selected" }));

    const receipt = await screen.findByRole("status");
    expect(
      within(receipt).queryByRole("link", { name: "View my bookings" }),
    ).toBeNull();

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
  });

  it("refreshes availability and prunes/clamps stale slots on 409 or INACTIVE_SERVICE_UNIT without extra refresh on 500", async () => {
    let availabilityFetchCount = 0;
    let batchAttempt = 0;
    const detail = makeServiceDetail();
    const slot1: ServiceUpcomingSchedule = {
      id: "sch-1",
      serviceUnitId: "unit-1",
      startTime: futureDayTimeIso(1, 9, 0),
      endTime: futureDayTimeIso(1, 10, 0),
      capacity: 10,
      bookedCount: 0,
      remainingSeats: 10,
      isActive: true,
      availability: "OPEN",
    };
    const slot2: ServiceUpcomingSchedule = {
      id: "sch-2",
      serviceUnitId: "unit-2",
      startTime: futureDayTimeIso(1, 11, 0),
      endTime: futureDayTimeIso(1, 12, 0),
      capacity: 10,
      bookedCount: 0,
      remainingSeats: 10,
      isActive: true,
      availability: "OPEN",
    };

    const avail1 = makeAvailability(detail, [slot1, slot2]);
    // After 409/INACTIVE_SERVICE_UNIT: unit-2 became inactive (slot2 removed), slot1 has only 2 seats left
    const avail2: ServiceAvailabilityResponse = {
      serviceId: detail.id,
      serviceUnits: [{ id: "unit-1", name: "Court 1", isActive: true }],
      slots: [{ ...slot1, bookedCount: 8, remainingSeats: 2 }],
    };

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/svc-1") {
        return makeResponse(config, 200, detail);
      }
      if (config.url === "/services/svc-1/availability") {
        availabilityFetchCount += 1;
        return makeResponse(
          config,
          200,
          availabilityFetchCount === 1 ? avail1 : avail2,
        );
      }
      if (config.url === "/bookings/batch" && config.method === "post") {
        batchAttempt += 1;
        if (batchAttempt === 1) {
          throw makeHttpError(config, 400, {
            statusCode: 400,
            code: "INACTIVE_SERVICE_UNIT",
            message: "Service unit is no longer active",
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

    await screen.findByRole("heading", { name: "Morning Strength" });

    const slotButtons = screen.getAllByRole("button", { name: /left/i });
    await user.click(slotButtons[0]);
    await user.click(slotButtons[1]);

    // Increase slot1 quantity to 5
    const item1 = screen.getByTestId("tray-item-sch-1");
    const inc1 = within(item1).getByRole("button", {
      name: /Increase quantity/i,
    });
    for (let i = 0; i < 4; i += 1) {
      await user.click(inc1);
    }

    await user.click(screen.getByRole("button", { name: "Book selected" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Service unit is no longer active",
    );

    await waitFor(() => {
      expect(availabilityFetchCount).toBe(2);
    });
    // slot2 pruned, slot1 clamped to 2 remaining seats
    expect(screen.queryByTestId("tray-item-sch-2")).toBeNull();
    expect(
      within(screen.getByTestId("tray-item-sch-1")).getByLabelText(/Seats/i),
    ).toHaveValue(2);

    // 500 error should NOT trigger extra availability refresh
    await user.click(screen.getByRole("button", { name: "Book selected" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unexpected server error",
    );
    expect(availabilityFetchCount).toBe(2);
  });

  it("caps batch selection at 20 slots with a clear alert notice", async () => {
    const slots: ServiceUpcomingSchedule[] = Array.from(
      { length: 21 },
      (_, idx) => {
        const hour = 8 + Math.floor(idx / 3);
        const start = futureDayTimeIso(1, hour, (idx % 3) * 15);
        const end = futureDayTimeIso(1, hour, (idx % 3) * 15 + 10);
        return {
          id: `sch-cap-${idx}`,
          serviceUnitId: "unit-1",
          startTime: start,
          endTime: end,
          capacity: 10,
          bookedCount: 0,
          remainingSeats: 10,
          isActive: true,
          availability: "OPEN",
        };
      },
    );

    const serviceDetail = makeServiceDetail({
      id: "svc-cap",
      upcomingSchedules: slots,
    });
    const avail = makeAvailability(serviceDetail, slots);

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/svc-cap") {
        return makeResponse(config, 200, serviceDetail);
      }
      if (config.url === "/services/svc-cap/availability") {
        return makeResponse(config, 200, avail);
      }
      throw makeHttpError(config, 404, { message: "Unexpected URL" });
    };

    const user = userEvent.setup();
    renderServiceDetail("/services/svc-cap");
    await screen.findByRole("heading", { name: "Morning Strength" });

    const chipButtons = screen.getAllByRole("button", { name: /left/i });
    expect(chipButtons).toHaveLength(21);

    for (let i = 0; i < 20; i += 1) {
      await user.click(chipButtons[i]);
    }
    expect(screen.getByText("20 slots selected")).toBeInTheDocument();

    await user.click(chipButtons[20]);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You can select up to 20 slots in one booking.",
    );
    expect(screen.getByText("20 slots selected")).toBeInTheDocument();
  });
});
