import {
  act,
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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient, resetAuthRefreshState } from "../../api/client";
import { createAppStore } from "../../app/store";
import { initialAuthState } from "../auth/authSlice";
import type { Permission } from "../auth/authTypes";
import { ROLE_PERMISSIONS } from "../auth/authTypes";
import { CustomerBookingsPage } from "./CustomerBookingsPage";
import type { BookingStatus, BookingSummary } from "./bookingTypes";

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

function makeBooking(overrides: Partial<BookingSummary> = {}): BookingSummary {
  const startTime =
    overrides.schedule?.startTime ??
    new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();
  const endTime =
    overrides.schedule?.endTime ??
    new Date(Date.parse(startTime) + 60 * 60 * 1000).toISOString();

  return {
    id: overrides.id ?? "bk-1",
    customerId: "u-cust",
    scheduleId: "sch-1",
    processedById: null,
    cancelledById: null,
    quantity: 2,
    isExclusive: false,
    reservedSeats: 2,
    status: "PENDING",
    unitPrice: 150000,
    totalPrice: 300000,
    cancellationFee: 0,
    bookedAt: "2027-01-05T09:15:00.000Z",
    cancelledAt: null,
    createdAt: "2027-01-05T09:15:00.000Z",
    updatedAt: "2027-01-05T09:15:00.000Z",
    customer: {
      id: "u-cust",
      email: "customer@booking.local",
      fullName: "Sample Customer",
    },
    ...overrides,
    schedule: {
      id: "sch-1",
      serviceUnitId: "unit-1",
      serviceId: "svc-1",
      startTime,
      endTime,
      capacity: 6,
      bookedCount: 2,
      isActive: true,
      serviceUnit: {
        id: "unit-1",
        name: "Studio A",
        isActive: true,
      },
      ...overrides.schedule,
      service: {
        id: "svc-1",
        name: "Morning Yoga",
        durationMinutes: 60,
        price: 150000,
        bookingMode: "BOTH",
        isActive: true,
        provider: {
          id: "prov-1",
          name: "Zen Studio",
          isActive: true,
        },
        category: {
          id: "cat-1",
          name: "Yoga",
          slug: "yoga",
          isActive: true,
        },
        ...overrides.schedule?.service,
      },
    },
  };
}

function renderCustomerBookings(
  permissions: readonly Permission[] = ROLE_PERMISSIONS.CUSTOMER,
) {
  const store = createAppStore({
    bindClient: true,
    preloadedState: {
      auth: {
        ...initialAuthState,
        status: "authenticated",
        accessToken: "cust-jwt",
        user: {
          id: "u-cust",
          email: "customer@booking.local",
          fullName: "Sample Customer",
          role: "CUSTOMER",
          permissions: [...permissions],
        },
      },
    },
  });

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/customer/bookings"]}>
        <CustomerBookingsPage />
      </MemoryRouter>
    </Provider>,
  );
}

describe("CustomerBookingsPage", () => {
  const originalAdapter = apiClient.defaults.adapter;

  beforeEach(() => {
    resetAuthRefreshState();
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
    resetAuthRefreshState();
    vi.restoreAllMocks();
  });

  it("renders bookings, exclusive tag, conditional cancellation fee, collapsed details, and zero jargon", async () => {
    const items: BookingSummary[] = [
      makeBooking({
        id: "bk-pending-1",
        status: "PENDING",
        isExclusive: true,
        reservedSeats: 6,
        unitPrice: 150000,
        totalPrice: 900000,
        cancellationFee: 0,
      }),
      makeBooking({
        id: "bk-cancelled-1",
        status: "CANCELLED",
        isExclusive: false,
        reservedSeats: 1,
        unitPrice: 150001,
        totalPrice: 150001,
        cancellationFee: 75001,
        cancelledAt: "2027-01-06T10:00:00.000Z",
        schedule: {
          id: "sch-2",
          serviceUnitId: "unit-2",
          serviceId: "svc-2",
          startTime: "2027-01-12T08:00:00.000Z",
          endTime: "2027-01-12T09:00:00.000Z",
          capacity: 4,
          bookedCount: 0,
          isActive: true,
          serviceUnit: {
            id: "unit-2",
            name: "Court 1",
            isActive: true,
          },
          service: {
            id: "svc-2",
            name: "Private Court",
            durationMinutes: 60,
            price: 150001,
            bookingMode: "EXCLUSIVE_ONLY",
            isActive: true,
            provider: {
              id: "prov-2",
              name: "City Sports",
              isActive: true,
            },
            category: {
              id: "cat-2",
              name: "Sports",
              slug: "sports",
              isActive: true,
            },
          },
        },
      }),
    ];

    let capturedParams: Record<string, unknown> | undefined;
    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/bookings/me") {
        capturedParams = config.params as Record<string, unknown>;
        return makeResponse(config, 200, {
          data: items,
          meta: { total: 2, page: 1, limit: 10, totalPages: 1 },
        });
      }
      throw makeHttpError(config, 404, {});
    };

    renderCustomerBookings();

    expect(screen.getByRole("status")).toHaveTextContent(/Loading bookings/i);

    const firstServiceLink = await screen.findByRole("link", {
      name: "Morning Yoga",
    });
    expect(firstServiceLink).toHaveAttribute("href", "/services/svc-1");
    expect(screen.getByText("Zen Studio")).toBeInTheDocument();
    expect(screen.getByText("Private")).toBeInTheDocument();
    expect(screen.getByText("6 seats")).toBeInTheDocument();
    expect(screen.getByText(/900\.000\s₫/)).toBeInTheDocument();

    const firstCard = firstServiceLink.closest("article");
    expect(firstCard).not.toBeNull();
    expect(
      within(firstCard as HTMLElement).queryByText(/Cancellation fee/i),
    ).toBeNull();

    const secondServiceLink = screen.getByRole("link", {
      name: "Private Court",
    });
    expect(secondServiceLink).toHaveAttribute("href", "/services/svc-2");
    const secondCard = secondServiceLink.closest("article");
    expect(secondCard).not.toBeNull();
    expect(
      within(secondCard as HTMLElement).getByText(/Cancellation fee/i),
    ).toHaveTextContent(/75\.001\s₫/);

    const moreDetailsButtons = screen.getAllByText("More details");
    expect(moreDetailsButtons).toHaveLength(2);
    for (const summary of moreDetailsButtons) {
      expect(summary.closest("details")).not.toHaveAttribute("open");
    }
    expect(screen.getByText("bk-pending-1")).toBeInTheDocument();

    expect(capturedParams).toEqual({ page: 1, limit: 10 });

    const bodyText = document.body.textContent ?? "";
    expect(bodyText).not.toMatch(/Wave \d|JWT|cookie|ledger|scope|BK-PREVIEW/i);
    expect(bodyText).not.toMatch(/\/api\/v1\//);
    expect(bodyText).not.toContain("→");
    expect(bodyText).not.toContain("·");
    expect(bodyText).not.toMatch(/\bpreview\b/i);
  });

  it("applies status, UTC date range, page size, reset filters, and blocks inverted date ranges", async () => {
    const recordedParams: Array<Record<string, unknown>> = [];
    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/bookings/me") {
        recordedParams.push({
          ...(config.params as Record<string, unknown>),
        });
        return makeResponse(config, 200, {
          data: [],
          meta: { total: 0, page: 1, limit: 10, totalPages: 0 },
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderCustomerBookings();

    await waitFor(() => expect(recordedParams).toHaveLength(1));

    await user.click(screen.getByRole("button", { name: "Date filter help" }));
    expect(screen.getByText(/booking date \(UTC\)/i)).toBeInTheDocument();

    await user.selectOptions(
      screen.getByLabelText("Status"),
      "CONFIRMED" satisfies BookingStatus,
    );
    await waitFor(() => expect(recordedParams).toHaveLength(2));
    expect(recordedParams[1]).toEqual({
      status: "CONFIRMED",
      page: 1,
      limit: 10,
    });

    fireEvent.change(screen.getByLabelText("From date (UTC)"), {
      target: { value: "2027-01-15" },
    });
    await waitFor(() => expect(recordedParams).toHaveLength(3));
    expect(recordedParams[2]).toEqual({
      status: "CONFIRMED",
      from: "2027-01-15T00:00:00.000Z",
      page: 1,
      limit: 10,
    });

    fireEvent.change(screen.getByLabelText("To date (UTC)"), {
      target: { value: "2027-01-10" },
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Start date must be on or before end date.",
    );
    expect(recordedParams).toHaveLength(3);

    fireEvent.change(screen.getByLabelText("To date (UTC)"), {
      target: { value: "2027-01-20" },
    });
    await waitFor(() => expect(recordedParams).toHaveLength(4));
    expect(recordedParams[3]).toEqual({
      status: "CONFIRMED",
      from: "2027-01-15T00:00:00.000Z",
      to: "2027-01-20T23:59:59.999Z",
      page: 1,
      limit: 10,
    });

    await user.selectOptions(screen.getByLabelText("Per page"), "20");
    await waitFor(() => expect(recordedParams).toHaveLength(5));
    expect(recordedParams[4]).toEqual({
      status: "CONFIRMED",
      from: "2027-01-15T00:00:00.000Z",
      to: "2027-01-20T23:59:59.999Z",
      page: 1,
      limit: 20,
    });

    expect(
      screen.getByRole("navigation", { name: "Pagination" }),
    ).toHaveTextContent("Page 1 of 1");

    const emptyResetButtons = screen.getAllByRole("button", {
      name: "Reset filters",
    });
    expect(emptyResetButtons.length).toBeGreaterThanOrEqual(1);
    await user.click(emptyResetButtons[0]);

    await waitFor(() => expect(recordedParams).toHaveLength(6));
    expect(recordedParams[5]).toEqual({ page: 1, limit: 10 });
    expect(
      await screen.findByRole("link", { name: "Browse services" }),
    ).toHaveAttribute("href", "/");
  });

  it("displays ApiErrorBanner with Retry and supports pagination", async () => {
    let attempt = 0;
    const requestedPages: number[] = [];

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/bookings/me") {
        attempt += 1;
        if (attempt === 1) {
          throw makeHttpError(config, 500, {
            statusCode: 500,
            code: "INTERNAL_ERROR",
            message: "Unable to load bookings.",
            details: [],
          });
        }
        const page = Number(
          (config.params as Record<string, unknown> | undefined)?.page ?? 1,
        );
        requestedPages.push(page);
        return makeResponse(config, 200, {
          data: [makeBooking({ id: `bk-page-${page}` })],
          meta: { total: 12, page, limit: 10, totalPages: 2 },
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderCustomerBookings();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to load bookings.",
    );

    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("bk-page-1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("bk-page-2")).toBeInTheDocument();
    expect(requestedPages).toEqual([1, 2]);
  });

  it("ignores stale responses when filters change rapidly", async () => {
    let resolveFirst: ((value: AxiosResponse) => void) | undefined;
    let firstConfig: InternalAxiosRequestConfig | undefined;

    apiClient.defaults.adapter = (config) => {
      const params = config.params as Record<string, unknown> | undefined;
      if (config.url === "/bookings/me" && !params?.status) {
        firstConfig = config;
        return new Promise((resolve) => {
          resolveFirst = resolve;
        });
      }
      if (config.url === "/bookings/me" && params?.status === "CONFIRMED") {
        return Promise.resolve(
          makeResponse(config, 200, {
            data: [
              makeBooking({
                id: "bk-fresh",
                status: "CONFIRMED",
                schedule: {
                  id: "sch-fresh",
                  serviceUnitId: "unit-1",
                  serviceId: "svc-fresh",
                  startTime: "2027-01-20T10:00:00.000Z",
                  endTime: "2027-01-20T11:00:00.000Z",
                  capacity: 4,
                  bookedCount: 1,
                  isActive: true,
                  serviceUnit: {
                    id: "unit-1",
                    name: "Studio A",
                    isActive: true,
                  },
                  service: {
                    id: "svc-fresh",
                    name: "Confirmed Pilates",
                    durationMinutes: 60,
                    price: 200000,
                    bookingMode: "SHARED_ONLY",
                    isActive: true,
                    provider: {
                      id: "prov-1",
                      name: "Zen Studio",
                      isActive: true,
                    },
                    category: {
                      id: "cat-1",
                      name: "Pilates",
                      slug: "pilates",
                      isActive: true,
                    },
                  },
                },
              }),
            ],
            meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
          }),
        );
      }
      return Promise.reject(makeHttpError(config, 404, {}));
    };

    const user = userEvent.setup();
    renderCustomerBookings();

    await user.selectOptions(screen.getByLabelText("Status"), "CONFIRMED");
    expect(
      await screen.findByRole("link", { name: "Confirmed Pilates" }),
    ).toBeInTheDocument();

    await act(async () => {
      resolveFirst?.(
        makeResponse(firstConfig as InternalAxiosRequestConfig, 200, {
          data: [makeBooking({ id: "bk-stale" })],
          meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
        }),
      );
    });

    expect(screen.queryByRole("link", { name: "Morning Yoga" })).toBeNull();
    expect(
      screen.getByRole("link", { name: "Confirmed Pilates" }),
    ).toBeInTheDocument();
  });

  it("hides cancellation actions when booking:cancel_own permission is missing", async () => {
    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/bookings/me") {
        return makeResponse(config, 200, {
          data: [makeBooking({ id: "bk-no-cancel", status: "PENDING" })],
          meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
        });
      }
      throw makeHttpError(config, 404, {});
    };

    renderCustomerBookings(["booking:read_own"]);

    expect(
      await screen.findByRole("link", { name: "Morning Yoga" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel booking" })).toBeNull();
  });

  it("shows exact 50% BigInt fee in confirmation, cancels booking, and reloads list", async () => {
    let nowMs = Date.parse("2027-01-10T00:00:00.000Z");
    vi.spyOn(Date, "now").mockImplementation(() => nowMs);

    const lateConfirmed = makeBooking({
      id: "bk-late-1",
      status: "CONFIRMED",
      totalPrice: 150001,
      unitPrice: 150001,
      reservedSeats: 1,
      schedule: {
        id: "sch-late",
        serviceUnitId: "unit-1",
        serviceId: "svc-1",
        startTime: "2027-01-10T12:00:00.000Z",
        endTime: "2027-01-10T13:00:00.000Z",
        capacity: 4,
        bookedCount: 1,
        isActive: true,
        serviceUnit: {
          id: "unit-1",
          name: "Studio A",
          isActive: true,
        },
        service: {
          id: "svc-1",
          name: "Evening Breathwork",
          durationMinutes: 60,
          price: 150001,
          bookingMode: "SHARED_ONLY",
          isActive: true,
          provider: { id: "prov-1", name: "Zen Studio", isActive: true },
          category: { id: "cat-1", name: "Yoga", slug: "yoga", isActive: true },
        },
      },
    });

    let cancelled = false;
    let cancelCalls = 0;

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/bookings/me") {
        return makeResponse(config, 200, {
          data: [
            cancelled
              ? {
                  ...lateConfirmed,
                  status: "CANCELLED" as const,
                  cancellationFee: 75001,
                  cancelledAt: "2027-01-10T00:05:00.000Z",
                }
              : lateConfirmed,
          ],
          meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
        });
      }
      if (config.url === "/bookings/me/bk-late-1/cancel") {
        cancelCalls += 1;
        cancelled = true;
        return makeResponse(config, 200, {
          ...lateConfirmed,
          status: "CANCELLED",
          cancellationFee: 75001,
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderCustomerBookings();

    const cancelButton = await screen.findByRole("button", {
      name: "Cancel booking",
    });
    await user.click(cancelButton);

    expect(screen.getByText(/50%/)).toBeInTheDocument();
    expect(screen.getByText(/75\.001\s₫/)).toBeInTheDocument();
    expect(screen.getByText(/75\.000\s₫/)).toBeInTheDocument();

    nowMs += 60_000;
    await user.click(screen.getByRole("button", { name: "Confirm cancel" }));

    await waitFor(() => expect(cancelCalls).toBe(1));
    expect(
      await screen.findByText(/Cancellation fee:\s*75\.001\s₫/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel booking" })).toBeNull();
  });

  it("blocks invalid cancel when slot starts before Confirm cancel and reloads bookings", async () => {
    let nowMs = Date.parse("2027-01-10T11:59:00.000Z");
    vi.spyOn(Date, "now").mockImplementation(() => nowMs);

    const imminent = makeBooking({
      id: "bk-imminent",
      status: "PENDING",
      schedule: {
        id: "sch-imm",
        serviceUnitId: "unit-1",
        serviceId: "svc-1",
        startTime: "2027-01-10T12:00:00.000Z",
        endTime: "2027-01-10T13:00:00.000Z",
        capacity: 4,
        bookedCount: 1,
        isActive: true,
        serviceUnit: {
          id: "unit-1",
          name: "Studio A",
          isActive: true,
        },
        service: {
          id: "svc-1",
          name: "Noon Stretch",
          durationMinutes: 60,
          price: 150000,
          bookingMode: "SHARED_ONLY",
          isActive: true,
          provider: { id: "prov-1", name: "Zen Studio", isActive: true },
          category: { id: "cat-1", name: "Yoga", slug: "yoga", isActive: true },
        },
      },
    });

    let listCalls = 0;
    let cancelCalls = 0;

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/bookings/me") {
        listCalls += 1;
        return makeResponse(config, 200, {
          data: [imminent],
          meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
        });
      }
      if (config.url === "/bookings/me/bk-imminent/cancel") {
        cancelCalls += 1;
        return makeResponse(config, 200, imminent);
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderCustomerBookings();

    await user.click(
      await screen.findByRole("button", { name: "Cancel booking" }),
    );
    expect(screen.getByText(/No fee applies \(0\s₫\)/)).toBeInTheDocument();

    nowMs = Date.parse("2027-01-10T12:00:05.000Z");
    await user.click(screen.getByRole("button", { name: "Confirm cancel" }));

    await waitFor(() => expect(listCalls).toBe(2));
    expect(cancelCalls).toBe(0);
    expect(screen.queryByRole("button", { name: "Confirm cancel" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Cancellation unavailable" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Cancellation policy note" }),
    ).toBeInTheDocument();
  });

  it("shows ApiErrorBanner and reloads bookings when cancel returns 409", async () => {
    let listCalls = 0;
    const pending = makeBooking({ id: "bk-stale-status", status: "PENDING" });

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/bookings/me") {
        listCalls += 1;
        return makeResponse(config, 200, {
          data: [
            listCalls === 1
              ? pending
              : { ...pending, status: "COMPLETED" as const },
          ],
          meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
        });
      }
      if (config.url === "/bookings/me/bk-stale-status/cancel") {
        throw makeHttpError(config, 409, {
          statusCode: 409,
          code: "INVALID_BOOKING_TRANSITION",
          message: "Booking has already been completed.",
          details: [],
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderCustomerBookings();

    await user.click(
      await screen.findByRole("button", { name: "Cancel booking" }),
    );
    await user.click(screen.getByRole("button", { name: "Confirm cancel" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Booking has already been completed.",
    );
    await waitFor(() => expect(listCalls).toBe(2));
    expect(
      await within(screen.getByRole("article")).findByText("Completed"),
    ).toBeInTheDocument();
  });
});
