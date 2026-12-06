import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AxiosError, AxiosHeaders } from "axios";
import type {
  AxiosAdapter,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from "axios";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { apiClient, resetAuthRefreshState } from "../../api/client";
import { createAppStore } from "../../app/store";
import { PublicLayout } from "../../components/layouts/PublicLayout";
import { HomePage } from "../home/HomePage";
import { initialAuthState } from "./authSlice";
import type { AuthState } from "./authSlice";
import { ROLE_PERMISSIONS } from "./authTypes";
import { LoginPage } from "./LoginPage";
import { RegisterPage } from "./RegisterPage";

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

function renderWithStore(
  initialEntries: Array<string | { pathname: string; state?: unknown }>,
  authOverride?: Partial<AuthState>,
) {
  const testStore = createAppStore({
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
    <Provider store={testStore}>
      <MemoryRouter initialEntries={initialEntries}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
          </Route>
          <Route path="/customer" element={<div>Customer Destination</div>} />
          <Route path="/staff" element={<div>Staff Destination</div>} />
          <Route path="/admin" element={<div>Admin Destination</div>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );

  return testStore;
}

describe("LoginPage, RegisterPage, and PublicLayout/HomePage", () => {
  const originalAdapter = apiClient.defaults.adapter;

  beforeEach(() => {
    resetAuthRefreshState();
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
    resetAuthRefreshState();
  });

  it("validates login inputs inline without calling API when invalid", async () => {
    let loginApiCalled = false;
    apiClient.defaults.adapter = async (config) => {
      loginApiCalled = true;
      throw makeHttpError(config, 500, {});
    };

    const user = userEvent.setup();
    renderWithStore(["/login"]);

    expect(
      screen.getByRole("heading", { name: "Sign in" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Welcome back.")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Email address"), "bad-email");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(loginApiCalled).toBe(false);
    expect(
      screen.getByText("Enter a valid email address."),
    ).toBeInTheDocument();
    expect(screen.getByText("Password is required.")).toBeInTheDocument();
  });

  it("shows Spec 4.4 error feedback on 401 and redirects authenticated staff to /staff", async () => {
    const adapter: AxiosAdapter = async (config) => {
      const body =
        typeof config.data === "string" ? JSON.parse(config.data) : config.data;
      if (config.url === "/auth/login" && body?.password === "ValidPass123!") {
        return makeResponse(config, 200, {
          user: {
            id: "u-staff",
            email: "staff@booking.local",
            fullName: "Booking Staff",
            role: "STAFF",
            permissions: [...ROLE_PERMISSIONS.STAFF],
          },
          accessToken: "staff-jwt",
        });
      }
      throw makeHttpError(config, 401, {
        statusCode: 401,
        error: "Unauthorized",
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password",
        details: [],
      });
    };
    apiClient.defaults.adapter = adapter;

    const user = userEvent.setup();
    renderWithStore(["/login"]);

    await user.type(
      screen.getByLabelText("Email address"),
      "staff@booking.local",
    );
    const passwordInput = screen.getByLabelText("Password");
    expect(passwordInput).toHaveAttribute("type", "password");
    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(passwordInput).toHaveAttribute("type", "text");
    await user.click(screen.getByRole("button", { name: "Hide password" }));
    expect(passwordInput).toHaveAttribute("type", "password");

    await user.type(passwordInput, "WrongPass!");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Invalid email or password");
    expect(alert).toHaveTextContent("INVALID_CREDENTIALS");

    await user.clear(passwordInput);
    await user.type(passwordInput, "ValidPass123!");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("Staff Destination")).toBeInTheDocument();
  });

  it("validates UTF-8 72-byte ceiling on register and handles 409 then 201 redirect to /customer", async () => {
    const adapter: AxiosAdapter = async (config) => {
      const body =
        typeof config.data === "string" ? JSON.parse(config.data) : config.data;
      if (
        config.url === "/auth/register" &&
        body?.email === "taken@booking.local"
      ) {
        throw makeHttpError(config, 409, {
          statusCode: 409,
          error: "Conflict",
          code: "EMAIL_ALREADY_EXISTS",
          message: "Email already exists",
          details: [],
        });
      }
      if (config.url === "/auth/register") {
        return makeResponse(config, 201, {
          user: {
            id: "u-new",
            email: body.email,
            fullName: body.fullName,
            role: "CUSTOMER",
            permissions: [...ROLE_PERMISSIONS.CUSTOMER],
          },
          accessToken: "new-customer-jwt",
        });
      }
      throw makeHttpError(config, 404, {});
    };
    apiClient.defaults.adapter = adapter;

    const user = userEvent.setup();
    renderWithStore(["/register"]);

    expect(
      screen.getByRole("heading", { name: "Create account" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Book services and check upcoming times."),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText("Full name"), "Alex Nguyen");
    await user.type(
      screen.getByLabelText("Email address"),
      "taken@booking.local",
    );
    await user.type(screen.getByLabelText("Password"), "ệ".repeat(25));
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(
      screen.getByText("Password must not exceed 72 UTF-8 bytes."),
    ).toBeInTheDocument();

    const pwInput = screen.getByLabelText("Password");
    await user.clear(pwInput);
    await user.type(pwInput, "StrongPassword1!");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Email already exists");
    expect(alert).toHaveTextContent("EMAIL_ALREADY_EXISTS");

    const emailInput = screen.getByLabelText("Email address");
    await user.clear(emailInput);
    await user.type(emailInput, "alex@booking.local");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByText("Customer Destination")).toBeInTheDocument();
  });

  it("rejects unsafe open-redirect state targets and redirects signed-in users away from /login", async () => {
    renderWithStore(
      [
        {
          pathname: "/login",
          state: { from: "//evil.example.com/steal" },
        },
      ],
      {
        status: "authenticated",
        accessToken: "admin-token",
        user: {
          id: "u-admin",
          email: "admin@booking.local",
          fullName: "System Admin",
          role: "ADMIN",
          permissions: [...ROLE_PERMISSIONS.ADMIN],
        },
      },
    );

    expect(await screen.findByText("Admin Destination")).toBeInTheDocument();
  });

  it("keeps / publicly accessible for signed-in users and supports sign out in header", async () => {
    apiClient.defaults.adapter = async (config) => {
      if (config.url === "/auth/logout") {
        return makeResponse(config, 204, null);
      }
      throw makeHttpError(config, 404, {});
    };

    const user = userEvent.setup();
    const store = renderWithStore(["/"], {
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
      screen.getByRole("heading", {
        name: "Book trusted local services",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Browse open times, compare prices, and reserve your spot.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Wave 3/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/HTTP-only/i)).not.toBeInTheDocument();

    const banner = screen.getByRole("banner");
    expect(
      within(banner).getByRole("link", { name: "Services" }),
    ).toBeInTheDocument();
    expect(
      within(banner).getByRole("link", { name: "Overview" }),
    ).toBeInTheDocument();
    expect(
      within(banner).queryByRole("link", { name: "Workspaces" }),
    ).toBeNull();
    expect(within(banner).queryByRole("link", { name: "Policies" })).toBeNull();
    expect(within(banner).getByText("Sample Customer")).toBeInTheDocument();
    expect(
      within(banner).getByRole("link", { name: "Open workspace" }),
    ).toHaveAttribute("href", "/customer");

    const policySummary = screen.getByText("Cancellation policy");
    const policyDetails = policySummary.closest("details");
    expect(policyDetails).not.toBeNull();
    expect(policyDetails).not.toHaveAttribute("open");
    await user.click(policySummary);
    expect(policyDetails).toHaveAttribute("open");
    expect(policyDetails).toHaveTextContent("50%");

    await user.click(screen.getByRole("button", { name: "Sign out" }));

    await waitFor(() =>
      expect(store.getState().auth.status).toBe("unauthenticated"),
    );
    expect(
      within(screen.getByRole("banner")).getByRole("link", { name: "Sign in" }),
    ).toBeInTheDocument();
  });
});
