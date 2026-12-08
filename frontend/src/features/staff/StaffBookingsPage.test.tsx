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
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { apiClient, resetAuthRefreshState } from "../../api/client";
import { createAppStore } from "../../app/store";
import { initialAuthState } from "../auth/authSlice";
import type { Permission } from "../auth/authTypes";
import { ROLE_PERMISSIONS } from "../auth/authTypes";
import type { BookingStatus, BookingSummary } from "../bookings/bookingTypes";
import type {
  Provider as CatalogProvider,
  ServiceSummary,
} from "../catalog/catalogTypes";
import { StaffBookingsPage } from "./StaffBookingsPage";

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
  const startTime = overrides.schedule?.startTime ?? "2027-02-10T09:00:00.000Z";
  const endTime = overrides.schedule?.endTime ?? "2027-02-10T10:00:00.000Z";

  return {
    id: overrides.id ?? "bk-staff-1",
    customerId: "u-cust-1",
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
    bookedAt: "2027-02-01T08:00:00.000Z",
    cancelledAt: null,
    createdAt: "2027-02-01T08:00:00.000Z",
    updatedAt: "2027-02-01T08:00:00.000Z",
    customer: {
      id: "u-cust-1",
      email: "alice@example.com",
      fullName: "Alice Nguyen",
      ...overrides.customer,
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

function makeService(id: string, name: string): ServiceSummary {
  return {
    id,
    providerId: "prov-1",
    categoryId: "cat-1",
    name,
    description: null,
    durationMinutes: 60,
    price: 150000,
    capacity: 6,
    bookingMode: "BOTH",
    isActive: true,
    provider: {
      id: "prov-1",
      name: "Zen Studio",
      address: null,
      phone: null,
      isActive: true,
    },
    category: {
      id: "cat-1",
      name: "Yoga",
      slug: "yoga",
      isActive: true,
    },
    serviceUnits: [
      {
        id: "unit-1",
        serviceId: id,
        name: "Studio A",
        isActive: true,
        createdAt: "2027-01-01T00:00:00.000Z",
        updatedAt: "2027-01-01T00:00:00.000Z",
      },
    ],
    createdAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-01T00:00:00.000Z",
  };
}

function makeProvider(id: string, name: string): CatalogProvider {
  return {
    id,
    name,
    address: null,
    phone: null,
    isActive: true,
    createdAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-01T00:00:00.000Z",
  };
}

function renderStaffBookings(
  permissions: readonly Permission[] = ROLE_PERMISSIONS.STAFF,
) {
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
          fullName: "Booking Staff",
          role: "STAFF",
          permissions: [...permissions],
        },
      },
    },
  });

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/staff/bookings"]}>
        <StaffBookingsPage />
      </MemoryRouter>
    </Provider>,
  );
}

describe("StaffBookingsPage", () => {
  const originalAdapter = apiClient.defaults.adapter;

  beforeEach(() => {
    resetAuthRefreshState();
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
    resetAuthRefreshState();
  });

  it("renders queue rows with customer info, service, venue, private tag, conditional fee, collapsed details, and zero jargon", async () => {
    const items: BookingSummary[] = [
      makeBooking({
        id: "bk-q-1",
        status: "PENDING",
        isExclusive: true,
        reservedSeats: 6,
        totalPrice: 900000,
        cancellationFee: 0,
      }),
      makeBooking({
        id: "bk-q-2",
        status: "CANCELLED",
        isExclusive: false,
        reservedSeats: 1,
        unitPrice: 200000,
        totalPrice: 200000,
        cancellationFee: 100000,
        cancelledAt: "2027-02-02T11:00:00.000Z",
        customer: {
          id: "u-cust-2",
          email: "bob@example.com",
          fullName: "Bob Tran",
        },
        schedule: {
          id: "sch-2",
          serviceUnitId: "unit-2",
          serviceId: "svc-2",
          startTime: "2027-02-11T14:00:00.000Z",
          endTime: "2027-02-11T15:00:00.000Z",
          capacity: 4,
          bookedCount: 0,
          isActive: true,
          serviceUnit: {
            id: "unit-2",
            name: "Loft 1",
            isActive: true,
          },
          service: {
            id: "svc-2",
            name: "Sound Bath",
            durationMinutes: 60,
            price: 200000,
            bookingMode: "SHARED_ONLY",
            isActive: true,
            provider: { id: "prov-2", name: "Calm Loft", isActive: true },
            category: {
              id: "cat-1",
              name: "Yoga",
              slug: "yoga",
              isActive: true,
            },
          },
        },
      }),
    ];

    const visitedUrls: string[] = [];
    apiClient.defaults.adapter = async (config) => {
      visitedUrls.push(config.url ?? "");
      if (config.url === "/services/manage") {
        return makeResponse(config, 200, {
          data: [makeService("svc-1", "Morning Yoga")],
          meta: { total: 1, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/providers/manage") {
        return makeResponse(config, 200, {
          data: [makeProvider("prov-1", "Zen Studio")],
          meta: { total: 1, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/bookings") {
        return makeResponse(config, 200, {
          data: items,
          meta: { total: 2, page: 1, limit: 10, totalPages: 1 },
        });
      }
      throw makeHttpError(config, 404, {});
    };

    renderStaffBookings();

    expect(screen.getByRole("status")).toHaveTextContent(/Loading bookings/i);

    expect(await screen.findByText("Alice Nguyen")).toBeInTheDocument();
    expect(screen.getByText("alice@example.com")).toBeInTheDocument();
    const firstRow = screen.getByText("Alice Nguyen").closest("article");
    expect(firstRow).not.toBeNull();
    expect(
      within(firstRow as HTMLElement).getByText("Morning Yoga"),
    ).toBeInTheDocument();
    expect(
      within(firstRow as HTMLElement).getByText("Zen Studio"),
    ).toBeInTheDocument();
    expect(
      within(firstRow as HTMLElement).getByText("Private"),
    ).toBeInTheDocument();
    expect(
      within(firstRow as HTMLElement).getByText("6 seats"),
    ).toBeInTheDocument();
    expect(
      within(firstRow as HTMLElement).getByText(/900\.000\s₫/),
    ).toBeInTheDocument();
    expect(
      within(firstRow as HTMLElement).queryByText(/Cancellation fee/i),
    ).toBeNull();

    const secondRow = screen.getByText("Bob Tran").closest("article");
    expect(secondRow).not.toBeNull();
    expect(
      within(secondRow as HTMLElement).getByText(/Cancellation fee/i),
    ).toHaveTextContent(/100\.000\s₫/);

    const detailsToggles = screen.getAllByText("More details");
    expect(detailsToggles).toHaveLength(2);
    for (const toggle of detailsToggles) {
      expect(toggle.closest("details")).not.toHaveAttribute("open");
    }

    expect(visitedUrls).toContain("/services/manage");
    expect(visitedUrls).toContain("/providers/manage");

    const bodyText = document.body.textContent ?? "";
    expect(bodyText).not.toMatch(/Wave \d|JWT|cookie|ledger|scope|BK-PREVIEW/i);
    expect(bodyText).not.toMatch(/\/api\/v1\//);
    expect(bodyText).not.toContain("→");
    expect(bodyText).not.toContain("·");
    expect(bodyText).not.toMatch(/\bpreview\b/i);
  });

  it("uses public service/provider endpoints when manage permissions are absent and applies ManageListBookingsQueryDto filters without search", async () => {
    const visitedUrls: string[] = [];
    const recordedBookingParams: Array<Record<string, unknown>> = [];

    apiClient.defaults.adapter = async (config) => {
      visitedUrls.push(config.url ?? "");
      if (config.url === "/services") {
        return makeResponse(config, 200, {
          data: [makeService("svc-pub-1", "Public Pilates")],
          meta: { total: 1, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/providers") {
        return makeResponse(config, 200, {
          data: [makeProvider("prov-pub-1", "Public Studio")],
          meta: { total: 1, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/bookings") {
        recordedBookingParams.push({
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
    renderStaffBookings(["booking:read_all"]);

    await waitFor(() => expect(recordedBookingParams).toHaveLength(1));
    expect(visitedUrls).toContain("/services");
    expect(visitedUrls).toContain("/providers");
    expect(visitedUrls).not.toContain("/services/manage");
    expect(visitedUrls).not.toContain("/providers/manage");
    expect(screen.queryByPlaceholderText(/search/i)).toBeNull();

    await user.click(screen.getByRole("button", { name: "Date filter help" }));
    expect(screen.getByText(/booking date \(UTC\)/i)).toBeInTheDocument();

    await user.selectOptions(
      screen.getByLabelText("Status"),
      "CONFIRMED" satisfies BookingStatus,
    );
    await waitFor(() => expect(recordedBookingParams).toHaveLength(2));

    await user.selectOptions(screen.getByLabelText("Service"), "svc-pub-1");
    await waitFor(() => expect(recordedBookingParams).toHaveLength(3));

    await user.selectOptions(screen.getByLabelText("Provider"), "prov-pub-1");
    await waitFor(() => expect(recordedBookingParams).toHaveLength(4));

    fireEvent.change(screen.getByLabelText("From date (UTC)"), {
      target: { value: "2027-02-05" },
    });
    await waitFor(() => expect(recordedBookingParams).toHaveLength(5));

    fireEvent.change(screen.getByLabelText("To date (UTC)"), {
      target: { value: "2027-02-01" },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Start date must be on or before end date.",
    );
    expect(recordedBookingParams).toHaveLength(5);

    fireEvent.change(screen.getByLabelText("To date (UTC)"), {
      target: { value: "2027-02-12" },
    });
    await waitFor(() => expect(recordedBookingParams).toHaveLength(6));

    await user.selectOptions(screen.getByLabelText("Per page"), "20");
    await waitFor(() => expect(recordedBookingParams).toHaveLength(7));

    expect(recordedBookingParams[6]).toEqual({
      status: "CONFIRMED",
      serviceId: "svc-pub-1",
      providerId: "prov-pub-1",
      from: "2027-02-05T00:00:00.000Z",
      to: "2027-02-12T23:59:59.999Z",
      page: 1,
      limit: 20,
    });
    expect(recordedBookingParams[6]).not.toHaveProperty("search");

    expect(
      screen.getByRole("navigation", { name: "Pagination" }),
    ).toHaveTextContent("Page 1 of 1");

    await user.click(
      screen.getAllByRole("button", { name: "Reset filters" })[0],
    );
    await waitFor(() => expect(recordedBookingParams).toHaveLength(8));
    expect(recordedBookingParams[7]).toEqual({ page: 1, limit: 10 });
  });

  it("displays ApiErrorBanner with Retry, supports pagination, and ignores stale responses", async () => {
    let resolveFirst: ((value: AxiosResponse) => void) | undefined;
    let firstConfig: InternalAxiosRequestConfig | undefined;
    let callCount = 0;

    apiClient.defaults.adapter = (config) => {
      if (
        config.url === "/services/manage" ||
        config.url === "/providers/manage"
      ) {
        return Promise.resolve(
          makeResponse(config, 200, {
            data: [],
            meta: { total: 0, page: 1, limit: 50, totalPages: 1 },
          }),
        );
      }
      if (config.url === "/bookings") {
        const params = config.params as Record<string, unknown> | undefined;
        callCount += 1;
        if (callCount === 1) {
          return Promise.reject(
            makeHttpError(config, 500, {
              statusCode: 500,
              code: "INTERNAL_ERROR",
              message: "Unable to load queue.",
              details: [],
            }),
          );
        }
        if (callCount === 2 && !params?.status) {
          firstConfig = config;
          return new Promise((resolve) => {
            resolveFirst = resolve;
          });
        }
        const page = Number(params?.page ?? 1);
        return Promise.resolve(
          makeResponse(config, 200, {
            data: [
              makeBooking({
                id: `bk-page-${page}`,
                status: (params?.status as BookingStatus) || "PENDING",
                customer: {
                  id: "u-1",
                  email: `page${page}@example.com`,
                  fullName: `Customer Page ${page}`,
                },
              }),
            ],
            meta: { total: 12, page, limit: 10, totalPages: 2 },
          }),
        );
      }
      return Promise.reject(makeHttpError(config, 404, {}));
    };

    const user = userEvent.setup();
    renderStaffBookings();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to load queue.",
    );

    await user.click(screen.getByRole("button", { name: "Retry" }));
    await user.selectOptions(screen.getByLabelText("Status"), "CONFIRMED");

    expect(await screen.findByText("Customer Page 1")).toBeInTheDocument();

    await act(async () => {
      resolveFirst?.(
        makeResponse(firstConfig as InternalAxiosRequestConfig, 200, {
          data: [
            makeBooking({
              id: "bk-stale",
              customer: {
                id: "u-stale",
                email: "stale@example.com",
                fullName: "Stale Customer",
              },
            }),
          ],
          meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
        }),
      );
    });

    expect(screen.queryByText("Stale Customer")).toBeNull();
    expect(screen.getByText("Customer Page 1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Customer Page 2")).toBeInTheDocument();
  });

  it("allows staff transitions even when startTime is in the past and hides actions without booking:process", async () => {
    const pastPending = makeBooking({
      id: "bk-past-pending",
      status: "PENDING",
      schedule: {
        id: "sch-past",
        serviceUnitId: "unit-1",
        serviceId: "svc-1",
        startTime: "2020-01-01T08:00:00.000Z",
        endTime: "2020-01-01T09:00:00.000Z",
        capacity: 6,
        bookedCount: 2,
        isActive: true,
        serviceUnit: {
          id: "unit-1",
          name: "Studio A",
          isActive: true,
        },
        service: {
          id: "svc-1",
          name: "Past Session",
          durationMinutes: 60,
          price: 150000,
          bookingMode: "BOTH",
          isActive: true,
          provider: { id: "prov-1", name: "Zen Studio", isActive: true },
          category: { id: "cat-1", name: "Yoga", slug: "yoga", isActive: true },
        },
      },
    });

    let currentStatus: BookingStatus = "PENDING";
    const transitionCalls: string[] = [];

    apiClient.defaults.adapter = async (config) => {
      if (
        config.url === "/services" ||
        config.url === "/providers" ||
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
          data: [{ ...pastPending, status: currentStatus }],
          meta: { total: 1, page: 1, limit: 10, totalPages: 1 },
        });
      }
      if (config.url === "/bookings/bk-past-pending/confirm") {
        transitionCalls.push("confirm");
        currentStatus = "CONFIRMED";
        return makeResponse(config, 200, {
          ...pastPending,
          status: "CONFIRMED",
        });
      }
      if (config.url === "/bookings/bk-past-pending/complete") {
        transitionCalls.push("complete");
        currentStatus = "COMPLETED";
        return makeResponse(config, 200, {
          ...pastPending,
          status: "COMPLETED",
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const { unmount } = renderStaffBookings(["booking:read_all"]);
    expect(await screen.findByText("Past Session")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
    unmount();

    const user = userEvent.setup();
    renderStaffBookings(["booking:read_all", "booking:process"]);

    const confirmBtn = await screen.findByRole("button", { name: "Confirm" });
    expect(confirmBtn).toBeEnabled();
    expect(screen.getByRole("button", { name: "Reject" })).toBeEnabled();

    await user.click(confirmBtn);
    await waitFor(() => expect(transitionCalls).toEqual(["confirm"]));

    const completeBtn = await screen.findByRole("button", { name: "Complete" });
    expect(completeBtn).toBeEnabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();

    await user.click(completeBtn);
    await waitFor(() =>
      expect(transitionCalls).toEqual(["confirm", "complete"]),
    );
    expect(
      await within(screen.getByRole("article")).findByText("Completed"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Complete" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
  });

  it("requires inline confirmation for Reject and Cancel (noting 0% fee), locks concurrent row transitions, and reloads on 409", async () => {
    const pendingBooking = makeBooking({ id: "bk-1", status: "PENDING" });
    const confirmedBooking = makeBooking({
      id: "bk-2",
      status: "CONFIRMED",
      customer: {
        id: "u-cust-2",
        email: "cara@example.com",
        fullName: "Cara Le",
      },
    });

    let resolveReject: ((value: AxiosResponse) => void) | undefined;
    let rejectConfig: InternalAxiosRequestConfig | undefined;
    let listCalls = 0;
    let rows = [pendingBooking, confirmedBooking];

    apiClient.defaults.adapter = (config) => {
      if (
        config.url === "/services/manage" ||
        config.url === "/providers/manage"
      ) {
        return Promise.resolve(
          makeResponse(config, 200, {
            data: [],
            meta: { total: 0, page: 1, limit: 50, totalPages: 1 },
          }),
        );
      }
      if (config.url === "/bookings") {
        listCalls += 1;
        return Promise.resolve(
          makeResponse(config, 200, {
            data: rows,
            meta: { total: rows.length, page: 1, limit: 10, totalPages: 1 },
          }),
        );
      }
      if (config.url === "/bookings/bk-1/reject") {
        rejectConfig = config;
        return new Promise((resolve) => {
          resolveReject = resolve;
        });
      }
      if (config.url === "/bookings/bk-2/cancel") {
        return Promise.reject(
          makeHttpError(config, 409, {
            statusCode: 409,
            code: "INVALID_BOOKING_TRANSITION",
            message: "Booking has already been completed.",
            details: [],
          }),
        );
      }
      return Promise.reject(makeHttpError(config, 404, {}));
    };

    const user = userEvent.setup();
    renderStaffBookings();

    expect(await screen.findByText("Alice Nguyen")).toBeInTheDocument();

    // Open reject confirmation, verify Back cancels cleanly
    await user.click(screen.getByRole("button", { name: "Reject" }));
    expect(
      screen.getByRole("button", { name: "Confirm reject" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.queryByRole("button", { name: "Confirm reject" })).toBeNull();

    // Confirm reject and verify all row transition buttons lock while in-flight
    await user.click(screen.getByRole("button", { name: "Reject" }));
    await user.click(screen.getByRole("button", { name: "Confirm reject" }));

    expect(screen.getByRole("button", { name: "Complete" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();

    rows = [{ ...pendingBooking, status: "REJECTED" }, confirmedBooking];
    await act(async () => {
      resolveReject?.(
        makeResponse(rejectConfig as InternalAxiosRequestConfig, 200, {
          ...pendingBooking,
          status: "REJECTED",
        }),
      );
    });

    await waitFor(() => expect(listCalls).toBe(2));

    // Open staff cancel confirmation (0% fee) and trigger 409 reload
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText(/No fee applies \(0\s₫\)/)).toBeInTheDocument();
    rows = [
      { ...pendingBooking, status: "REJECTED" },
      { ...confirmedBooking, status: "COMPLETED" },
    ];
    await user.click(screen.getByRole("button", { name: "Confirm cancel" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Booking has already been completed.",
    );
    await waitFor(() => expect(listCalls).toBe(3));
    const caraRow = screen.getByText("Cara Le").closest("article");
    expect(caraRow).not.toBeNull();
    expect(
      within(caraRow as HTMLElement).getByText("Completed"),
    ).toBeInTheDocument();
  });
});
