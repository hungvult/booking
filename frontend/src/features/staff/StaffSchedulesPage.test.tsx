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
  Provider as CatalogProvider,
  ScheduleSummary,
  ServiceSummary,
} from "../catalog/catalogTypes";
import { StaffSchedulesPage } from "./StaffSchedulesPage";

const EXPLICIT_ISO_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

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
    description: null,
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
      {
        id: "unit-1b",
        serviceId: "svc-1",
        name: "Inactive Bay",
        isActive: false,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
    ],
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "svc-2",
    providerId: "prov-1",
    categoryId: "cat-1",
    name: "Evening Pilates",
    description: null,
    durationMinutes: 90,
    price: 220000,
    capacity: 8,
    bookingMode: "BOTH",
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
        id: "unit-2",
        serviceId: "svc-2",
        name: "Studio 2",
        isActive: true,
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
    ],
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
];

const SCHEDULES: ScheduleSummary[] = [
  {
    id: "sch-empty",
    serviceUnitId: "unit-1",
    serviceId: "svc-1",
    startTime: "2027-01-10T09:00:00.000Z",
    endTime: "2027-01-10T10:00:00.000Z",
    capacity: 12,
    bookedCount: 0,
    remainingSeats: 12,
    isActive: true,
    availability: "OPEN",
    serviceUnit: {
      id: "unit-1",
      name: "Default",
      isActive: true,
    },
    service: {
      id: "svc-1",
      name: "Morning Strength",
      durationMinutes: 60,
      price: 150000,
      bookingMode: "SHARED_ONLY",
      isActive: true,
      provider: { id: "prov-1", name: "Central Fitness", isActive: true },
      category: {
        id: "cat-1",
        name: "Fitness",
        slug: "fitness",
        isActive: true,
      },
    },
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
  {
    id: "sch-booked",
    serviceUnitId: "unit-2",
    serviceId: "svc-2",
    startTime: "2027-01-11T14:00:00.000Z",
    endTime: "2027-01-11T15:30:00.000Z",
    capacity: 8,
    bookedCount: 3,
    remainingSeats: 5,
    isActive: true,
    availability: "OPEN",
    serviceUnit: {
      id: "unit-2",
      name: "Studio 2",
      isActive: true,
    },
    service: {
      id: "svc-2",
      name: "Evening Pilates",
      durationMinutes: 90,
      price: 220000,
      bookingMode: "BOTH",
      isActive: true,
      provider: { id: "prov-1", name: "Central Fitness", isActive: true },
      category: {
        id: "cat-1",
        name: "Fitness",
        slug: "fitness",
        isActive: true,
      },
    },
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  },
];

function renderSchedulesPage(
  permissions: readonly Permission[] = ROLE_PERMISSIONS.STAFF,
  initialEntry = "/staff/schedules",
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
          fullName: "Operations Staff",
          role: "STAFF",
          permissions: [...permissions],
        },
      },
    },
  });

  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <StaffSchedulesPage />
      </MemoryRouter>
    </Provider>,
  );
}

describe("StaffSchedulesPage", () => {
  const originalAdapter = apiClient.defaults.adapter;

  beforeEach(() => {
    resetAuthRefreshState();
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
    resetAuthRefreshState();
  });

  it("reads ?serviceId= query param and respects partial permissions for service/provider dropdowns", async () => {
    const captured: InternalAxiosRequestConfig[] = [];
    apiClient.defaults.adapter = async (config) => {
      captured.push(config);
      if (config.url === "/services") {
        return makeResponse(config, 200, {
          data: SERVICES,
          meta: { total: 2, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/providers") {
        return makeResponse(config, 200, {
          data: PROVIDERS,
          meta: { total: 1, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/schedules/manage") {
        return makeResponse(config, 200, {
          data: [SCHEDULES[1]],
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

    renderSchedulesPage(
      ["schedule:manage"],
      "/staff/schedules?serviceId=svc-2",
    );

    expect(await screen.findByText("3 / 8")).toBeInTheDocument();
    const urls = captured.map((req) => req.url);
    expect(urls).toContain("/services");
    expect(urls).toContain("/providers");
    expect(urls).not.toContain("/services/manage");
    expect(urls).not.toContain("/providers/manage");

    const scheduleReq = captured.find((req) => req.url === "/schedules/manage");
    expect(scheduleReq?.params?.serviceId).toBe("svc-2");

    expect(screen.getByLabelText("Service")).toHaveValue("svc-2");
    expect(screen.getByLabelText("Filter by service")).toHaveValue("svc-2");
  });

  it("filters with ISO from/to, paginates, and creates a slot with default endTime omitted", async () => {
    const captured: InternalAxiosRequestConfig[] = [];
    apiClient.defaults.adapter = async (config) => {
      captured.push(config);
      if (config.url === "/services/manage") {
        return makeResponse(config, 200, {
          data: SERVICES,
          meta: { total: 2, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/providers/manage") {
        return makeResponse(config, 200, {
          data: PROVIDERS,
          meta: { total: 1, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/schedules/manage" && config.method === "get") {
        return makeResponse(config, 200, {
          data: SCHEDULES,
          meta: {
            total: 12,
            page: config.params?.page ?? 1,
            limit: 10,
            totalPages: 2,
          },
        });
      }
      if (config.url === "/schedules" && config.method === "post") {
        return makeResponse(config, 201, SCHEDULES[0]);
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderSchedulesPage(ROLE_PERMISSIONS.STAFF);

    expect(await screen.findByText("0 / 12")).toBeInTheDocument();
    expect(screen.getByTestId("auto-endtime-preview")).not.toHaveTextContent(
      "Select valid start time",
    );

    // Date filter converted to explicit ISO
    fireEvent.change(screen.getByLabelText("From"), {
      target: { value: "2027-01-10T00:00" },
    });
    await waitFor(() => {
      const lastScheduleReq = [...captured]
        .reverse()
        .find((req) => req.url === "/schedules/manage");
      expect(lastScheduleReq?.params?.from).toMatch(EXPLICIT_ISO_REGEX);
    });

    // Unit filter sends serviceUnitId
    await user.selectOptions(screen.getByLabelText("Filter by unit"), "unit-1");
    await waitFor(() => {
      const lastScheduleReq = [...captured]
        .reverse()
        .find((req) => req.url === "/schedules/manage");
      expect(lastScheduleReq?.params?.serviceUnitId).toBe("unit-1");
    });

    // Pagination
    await user.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => {
      const lastScheduleReq = [...captured]
        .reverse()
        .find((req) => req.url === "/schedules/manage");
      expect(lastScheduleReq?.params?.page).toBe(2);
    });

    // Only active units appear in Create Slot unit selector
    const unitSelect = screen.getByLabelText("Unit");
    expect(within(unitSelect).getByText("Default")).toBeInTheDocument();
    expect(within(unitSelect).queryByText("Inactive Bay")).toBeNull();

    // Create slot sends serviceUnitId
    fireEvent.change(screen.getByLabelText("Capacity (optional)"), {
      target: { value: "15" },
    });
    await user.click(screen.getByRole("button", { name: "Create slot" }));

    await waitFor(() => {
      const postReq = captured.find(
        (req) => req.url === "/schedules" && req.method === "post",
      );
      expect(postReq).toBeDefined();
      const body = parseBody(postReq?.data);
      expect(body.serviceUnitId).toBe("unit-1");
      expect("serviceId" in body).toBe(false);
      expect(body.startTime).toMatch(EXPLICIT_ISO_REGEX);
      expect(body.capacity).toBe(15);
      expect("endTime" in body).toBe(false);
    });
    expect(
      await screen.findByText("Schedule slot created."),
    ).toBeInTheDocument();
  });

  it("omits unchanged startTime/endTime on capacity-only edit and toggles slot status", async () => {
    const captured: InternalAxiosRequestConfig[] = [];
    apiClient.defaults.adapter = async (config) => {
      captured.push(config);
      if (config.url === "/services/manage") {
        return makeResponse(config, 200, {
          data: SERVICES,
          meta: { total: 2, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/providers/manage") {
        return makeResponse(config, 200, {
          data: PROVIDERS,
          meta: { total: 1, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/schedules/manage" && config.method === "get") {
        return makeResponse(config, 200, {
          data: SCHEDULES,
          meta: { total: 2, page: 1, limit: 10, totalPages: 1 },
        });
      }
      if (config.url === "/schedules/sch-empty" && config.method === "patch") {
        return makeResponse(config, 200, { ...SCHEDULES[0], capacity: 16 });
      }
      if (
        config.url === "/schedules/sch-empty/status" &&
        config.method === "patch"
      ) {
        return makeResponse(config, 200, { ...SCHEDULES[0], isActive: false });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderSchedulesPage(ROLE_PERMISSIONS.STAFF);

    const emptyRow = await screen.findByTestId("schedule-row-sch-empty");
    await user.click(within(emptyRow).getByRole("button", { name: "Edit" }));

    const editPanel = screen.getByTestId("edit-slot-panel");
    fireEvent.change(within(editPanel).getByLabelText("Capacity"), {
      target: { value: "16" },
    });
    await user.click(
      within(editPanel).getByRole("button", { name: "Save slot" }),
    );

    await waitFor(() => {
      const patchReq = captured.find(
        (req) => req.url === "/schedules/sch-empty" && req.method === "patch",
      );
      expect(patchReq).toBeDefined();
      const body = parseBody(patchReq?.data);
      expect(body).toEqual({ capacity: 16 });
      expect("serviceId" in body).toBe(false);
      expect("startTime" in body).toBe(false);
      expect("endTime" in body).toBe(false);
    });
    expect(await screen.findByText("Schedule slot saved.")).toBeInTheDocument();

    const refreshedEmptyRow = await screen.findByTestId(
      "schedule-row-sch-empty",
    );
    await user.click(
      within(refreshedEmptyRow).getByRole("button", { name: "Deactivate" }),
    );
    await waitFor(() => {
      const statusReq = captured.find(
        (req) =>
          req.url === "/schedules/sch-empty/status" && req.method === "patch",
      );
      expect(parseBody(statusReq?.data)).toEqual({ isActive: false });
    });
    expect(await screen.findByText("Slot deactivated.")).toBeInTheDocument();
  });

  it("locks booked slot times with InfoTip, guards min capacity, and handles 409 via ApiErrorBanner", async () => {
    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/manage") {
        return makeResponse(config, 200, {
          data: SERVICES,
          meta: { total: 2, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/providers/manage") {
        return makeResponse(config, 200, {
          data: PROVIDERS,
          meta: { total: 1, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/schedules/manage" && config.method === "get") {
        return makeResponse(config, 200, {
          data: SCHEDULES,
          meta: { total: 2, page: 1, limit: 10, totalPages: 1 },
        });
      }
      if (config.url === "/schedules/sch-booked" && config.method === "patch") {
        throw makeHttpError(config, 409, {
          statusCode: 409,
          code: "EXCLUSIVE_BOOKING_EXISTS",
          message: "Cannot modify capacity when an exclusive booking exists",
          details: [],
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderSchedulesPage(ROLE_PERMISSIONS.STAFF);

    const bookedRow = await screen.findByTestId("schedule-row-sch-booked");
    await user.click(within(bookedRow).getByRole("button", { name: "Edit" }));

    const bookedEditPanel = screen.getByTestId("edit-slot-panel");
    expect(within(bookedEditPanel).getByLabelText("Start time")).toBeDisabled();
    expect(within(bookedEditPanel).getByLabelText("End time")).toBeDisabled();

    await user.click(
      within(bookedEditPanel).getByRole("button", {
        name: "Time window rules",
      }),
    );
    expect(
      within(bookedEditPanel).getByText(
        "Times cannot change after bookings exist.",
      ),
    ).toBeInTheDocument();

    const bookedCap = within(bookedEditPanel).getByLabelText("Capacity");
    fireEvent.change(bookedCap, { target: { value: "2" } });
    await user.click(
      within(bookedEditPanel).getByRole("button", { name: "Save slot" }),
    );
    expect(within(bookedEditPanel).getByRole("alert")).toHaveTextContent(
      /3 booked seats/,
    );

    fireEvent.change(bookedCap, { target: { value: "10" } });
    await user.click(
      within(bookedEditPanel).getByRole("button", { name: "Save slot" }),
    );
    expect(await within(bookedEditPanel).findByRole("alert")).toHaveTextContent(
      "Cannot modify capacity when an exclusive booking exists",
    );
  });

  it("disables slot creation without active units and surfaces 409 SCHEDULE_OVERLAP", async () => {
    const servicesWithNoActiveUnits: ServiceSummary[] = [
      SERVICES[0],
      {
        ...SERVICES[1],
        serviceUnits: [
          {
            ...SERVICES[1].serviceUnits[0],
            isActive: false,
          },
        ],
      },
    ];

    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/services/manage") {
        return makeResponse(config, 200, {
          data: servicesWithNoActiveUnits,
          meta: { total: 2, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/providers/manage") {
        return makeResponse(config, 200, {
          data: PROVIDERS,
          meta: { total: 1, page: 1, limit: 50, totalPages: 1 },
        });
      }
      if (config.url === "/schedules/manage" && config.method === "get") {
        return makeResponse(config, 200, {
          data: SCHEDULES,
          meta: { total: 2, page: 1, limit: 10, totalPages: 1 },
        });
      }
      if (config.url === "/schedules" && config.method === "post") {
        throw makeHttpError(config, 409, {
          statusCode: 409,
          code: "SCHEDULE_OVERLAP",
          message:
            "Schedule overlaps with an existing active slot for this unit",
          details: [],
        });
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    renderSchedulesPage(ROLE_PERMISSIONS.STAFF);

    const emptyRow = await screen.findByTestId("schedule-row-sch-empty");
    expect(within(emptyRow).getByText("Default")).toBeInTheDocument();

    // Surface 409 SCHEDULE_OVERLAP on create
    await user.click(screen.getByRole("button", { name: "Create slot" }));
    const createPanel = screen.getByTestId("create-slot-panel");
    expect(await within(createPanel).findByRole("alert")).toHaveTextContent(
      "Schedule overlaps with an existing active slot for this unit",
    );

    // Selecting service with zero active units disables Create slot and shows notice
    await user.selectOptions(
      within(createPanel).getByLabelText("Service"),
      "svc-2",
    );
    expect(
      within(createPanel).getByText(
        "No active units for this service. Add or activate a unit before opening slots.",
      ),
    ).toBeInTheDocument();
    expect(
      within(createPanel).getByRole("button", { name: "Create slot" }),
    ).toBeDisabled();
  });
});
