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
import { ROLE_PERMISSIONS } from "../auth/authTypes";
import type { BookingsReportResponse } from "../bookings/bookingTypes";
import { StaffReportsPage } from "./StaffReportsPage";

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

function makeReport(
  overrides: Partial<BookingsReportResponse> = {},
): BookingsReportResponse {
  return {
    totalBookings: 6,
    grossAmount: 1400000,
    cancellationFees: 75000,
    realizedRevenue: 875000,
    byStatus: [
      {
        status: "PENDING",
        count: 1,
        grossAmount: 200000,
        cancellationFees: 0,
        realizedRevenue: 0,
      },
      {
        status: "CONFIRMED",
        count: 2,
        grossAmount: 500000,
        cancellationFees: 0,
        realizedRevenue: 500000,
      },
      {
        status: "REJECTED",
        count: 1,
        grossAmount: 250000,
        cancellationFees: 0,
        realizedRevenue: 0,
      },
      {
        status: "CANCELLED",
        count: 1,
        grossAmount: 150000,
        cancellationFees: 75000,
        realizedRevenue: 75000,
      },
      {
        status: "COMPLETED",
        count: 1,
        grossAmount: 300000,
        cancellationFees: 0,
        realizedRevenue: 300000,
      },
    ],
    byMonth: [
      {
        month: "2027-01",
        totalBookings: 4,
        pendingCount: 1,
        confirmedCount: 1,
        rejectedCount: 0,
        cancelledCount: 1,
        completedCount: 1,
        grossAmount: 950000,
        cancellationFees: 75000,
        realizedRevenue: 675000,
      },
      {
        month: "2027-02",
        totalBookings: 2,
        pendingCount: 0,
        confirmedCount: 1,
        rejectedCount: 1,
        cancelledCount: 0,
        completedCount: 0,
        grossAmount: 450000,
        cancellationFees: 0,
        realizedRevenue: 200000,
      },
    ],
    ...overrides,
  };
}

function renderStaffReports() {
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
          permissions: [...ROLE_PERMISSIONS.STAFF],
        },
      },
    },
  });

  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={["/staff/reports"]}>
        <StaffReportsPage />
      </MemoryRouter>
    </Provider>,
  );
}

describe("StaffReportsPage", () => {
  const originalAdapter = apiClient.defaults.adapter;

  beforeEach(() => {
    resetAuthRefreshState();
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
    resetAuthRefreshState();
    vi.restoreAllMocks();
  });

  it("renders KPI summary cards, status breakdown, monthly summary, InfoTips, and zero jargon", async () => {
    let capturedParams: Record<string, unknown> | undefined;
    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/reports/bookings") {
        capturedParams = config.params as Record<string, unknown>;
        return makeResponse(config, 200, makeReport());
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderStaffReports();

    expect(screen.getByRole("status")).toHaveTextContent(/Loading report/i);

    const kpiSection = await screen.findByRole("region", {
      name: "Report summary",
    });
    expect(within(kpiSection).getByText("Total bookings")).toBeInTheDocument();
    expect(within(kpiSection).getByText("6")).toBeInTheDocument();
    expect(within(kpiSection).getByText("Gross bookings")).toBeInTheDocument();
    expect(within(kpiSection).getByText(/1\.400\.000\s₫/)).toBeInTheDocument();
    expect(
      within(kpiSection).getByText("Cancellation fees"),
    ).toBeInTheDocument();
    expect(within(kpiSection).getByText(/^75\.000\s₫$/)).toBeInTheDocument();
    expect(within(kpiSection).getByText("Net revenue")).toBeInTheDocument();
    expect(within(kpiSection).getByText(/^875\.000\s₫$/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Net revenue help" }));
    expect(
      screen.getByText(/Confirmed and completed booking totals/i),
    ).toBeInTheDocument();

    const statusTable = screen.getByRole("table", {
      name: "Status breakdown",
    });
    expect(within(statusTable).getByText("Pending")).toBeInTheDocument();
    expect(within(statusTable).getByText("Confirmed")).toBeInTheDocument();
    expect(within(statusTable).getByText("Completed")).toBeInTheDocument();
    expect(within(statusTable).getByText("Cancelled")).toBeInTheDocument();
    expect(within(statusTable).getByText("Rejected")).toBeInTheDocument();

    const monthlyTable = screen.getByRole("table", {
      name: "Monthly summary (UTC)",
    });
    expect(within(monthlyTable).getByText("2027-01")).toBeInTheDocument();
    expect(within(monthlyTable).getByText("2027-02")).toBeInTheDocument();
    expect(within(monthlyTable).getByText(/675\.000\s₫/)).toBeInTheDocument();

    expect(capturedParams).toEqual({});

    const bodyText = document.body.textContent ?? "";
    expect(bodyText).not.toMatch(/Wave \d|JWT|cookie|ledger|scope|BK-PREVIEW/i);
    expect(bodyText).not.toMatch(/\/api\/v1\//);
    expect(bodyText).not.toContain("→");
    expect(bodyText).not.toContain("·");
    expect(bodyText).not.toMatch(/\bpreview\b/i);
  });

  it("supports UTC date presets, custom UTC date validation, and sends only from/to params", async () => {
    vi.spyOn(Date, "now").mockReturnValue(
      Date.parse("2027-03-15T14:00:00.000Z"),
    );
    const recordedParams: Array<Record<string, unknown>> = [];

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/reports/bookings") {
        recordedParams.push({
          ...(config.params as Record<string, unknown>),
        });
        return makeResponse(config, 200, makeReport());
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderStaffReports();

    await waitFor(() => expect(recordedParams).toHaveLength(1));

    await user.click(screen.getByRole("button", { name: "Date range help" }));
    expect(screen.getByText(/booking date \(UTC\)/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Last 7 days" }));
    await waitFor(() => expect(recordedParams).toHaveLength(2));
    expect(recordedParams[1]).toEqual({
      from: "2027-03-09T00:00:00.000Z",
      to: "2027-03-15T23:59:59.999Z",
    });

    await user.click(screen.getByRole("button", { name: "Last 30 days" }));
    await waitFor(() => expect(recordedParams).toHaveLength(3));
    expect(recordedParams[2]).toEqual({
      from: "2027-02-14T00:00:00.000Z",
      to: "2027-03-15T23:59:59.999Z",
    });

    await user.click(screen.getByRole("button", { name: "This month (UTC)" }));
    await waitFor(() => expect(recordedParams).toHaveLength(4));
    expect(recordedParams[3]).toEqual({
      from: "2027-03-01T00:00:00.000Z",
      to: "2027-03-15T23:59:59.999Z",
    });

    await user.click(screen.getByRole("button", { name: "All time" }));
    await waitFor(() => expect(recordedParams).toHaveLength(5));
    expect(recordedParams[4]).toEqual({});

    fireEvent.change(screen.getByLabelText("From date (UTC)"), {
      target: { value: "2027-03-20" },
    });
    await waitFor(() => expect(recordedParams).toHaveLength(6));

    fireEvent.change(screen.getByLabelText("To date (UTC)"), {
      target: { value: "2027-03-10" },
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Start date must be on or before end date.",
    );
    expect(recordedParams).toHaveLength(6);

    fireEvent.change(screen.getByLabelText("To date (UTC)"), {
      target: { value: "2027-03-25" },
    });
    await waitFor(() => expect(recordedParams).toHaveLength(7));
    expect(recordedParams[6]).toEqual({
      from: "2027-03-20T00:00:00.000Z",
      to: "2027-03-25T23:59:59.999Z",
    });
    for (const params of recordedParams) {
      expect(Object.keys(params).every((k) => k === "from" || k === "to")).toBe(
        true,
      );
    }
  });

  it("displays ApiErrorBanner with Retry, clean empty state, and ignores stale responses", async () => {
    let resolveFirst: ((value: AxiosResponse) => void) | undefined;
    let firstConfig: InternalAxiosRequestConfig | undefined;
    let attempt = 0;

    apiClient.defaults.adapter = (config) => {
      if (config.url === "/reports/bookings") {
        attempt += 1;
        const params = config.params as Record<string, unknown> | undefined;
        if (attempt === 1) {
          return Promise.reject(
            makeHttpError(config, 500, {
              statusCode: 500,
              code: "INTERNAL_ERROR",
              message: "Unable to load report.",
              details: [],
            }),
          );
        }
        if (attempt === 2 && !params?.from) {
          firstConfig = config;
          return new Promise((resolve) => {
            resolveFirst = resolve;
          });
        }
        return Promise.resolve(
          makeResponse(
            config,
            200,
            makeReport({
              totalBookings: 0,
              grossAmount: 0,
              cancellationFees: 0,
              realizedRevenue: 0,
              byStatus: [
                {
                  status: "PENDING",
                  count: 0,
                  grossAmount: 0,
                  cancellationFees: 0,
                  realizedRevenue: 0,
                },
              ],
              byMonth: [],
            }),
          ),
        );
      }
      return Promise.reject(makeHttpError(config, 404, {}));
    };

    const user = userEvent.setup();
    renderStaffReports();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Unable to load report.",
    );

    await user.click(screen.getByRole("button", { name: "Retry" }));
    await user.click(screen.getByRole("button", { name: "Last 7 days" }));

    expect(
      await screen.findByText("No bookings in this date range."),
    ).toBeInTheDocument();

    await act(async () => {
      resolveFirst?.(
        makeResponse(
          firstConfig as InternalAxiosRequestConfig,
          200,
          makeReport({ totalBookings: 99 }),
        ),
      );
    });

    expect(screen.queryByText("99")).toBeNull();
    expect(
      screen.getByText("No bookings in this date range."),
    ).toBeInTheDocument();
  });
});
