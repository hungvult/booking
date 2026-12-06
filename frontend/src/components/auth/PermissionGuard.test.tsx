import { render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { createAppStore } from "../../app/store";
import { initialAuthState } from "../../features/auth/authSlice";
import type { AuthState } from "../../features/auth/authSlice";
import { ROLE_PERMISSIONS } from "../../features/auth/authTypes";
import type { Permission } from "../../features/auth/authTypes";
import { PermissionGuard } from "./PermissionGuard";

function LoginSpy() {
  const location = useLocation();
  const state = location.state as { from?: string } | null;
  return <div>Login Page From: {state?.from ?? "none"}</div>;
}

function renderGuardRoute(
  authOverride: Partial<AuthState>,
  requiredPermissions: readonly Permission[] = ["user:manage"],
  initialPath = "/admin?tab=users",
  requiredAnyPermissions?: readonly Permission[],
) {
  const testStore = createAppStore({
    preloadedState: {
      auth: {
        ...initialAuthState,
        ...authOverride,
      },
    },
  });

  render(
    <Provider store={testStore}>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/login" element={<LoginSpy />} />
          <Route
            element={
              <PermissionGuard
                requiredPermissions={requiredPermissions}
                requiredAnyPermissions={requiredAnyPermissions}
              />
            }
          >
            <Route path="/admin" element={<div>Protected Admin Content</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

describe("PermissionGuard", () => {
  it("renders a session check frame during idle or checking without flashing login or mounting children", () => {
    renderGuardRoute({ status: "checking", user: null, accessToken: null });

    expect(screen.getByRole("status")).toHaveTextContent(
      "Checking session permissions",
    );
    expect(screen.queryByText(/Login Page/)).not.toBeInTheDocument();
    expect(
      screen.queryByText("Protected Admin Content"),
    ).not.toBeInTheDocument();
  });

  it("redirects unauthenticated visitors to /login with safe origin state", () => {
    renderGuardRoute({
      status: "unauthenticated",
      user: null,
      accessToken: null,
    });

    expect(
      screen.getByText("Login Page From: /admin?tab=users"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Protected Admin Content"),
    ).not.toBeInTheDocument();
  });

  it("renders inline 403 Access restricted panel without mounting children when permissions are missing", () => {
    renderGuardRoute(
      {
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
      ["user:manage"],
    );

    expect(
      screen.getByRole("heading", { name: "Access restricted" }),
    ).toBeInTheDocument();
    expect(screen.getByText("HTTP 403")).toBeInTheDocument();
    expect(screen.getByText("User: Manage")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Return to Staff workspace" }),
    ).toHaveAttribute("href", "/staff");
    expect(
      screen.queryByText("Protected Admin Content"),
    ).not.toBeInTheDocument();
  });

  it("renders protected child route when authenticated and all required permissions exist", () => {
    renderGuardRoute(
      {
        status: "authenticated",
        accessToken: "admin-jwt",
        user: {
          id: "u-admin",
          email: "admin@booking.local",
          fullName: "System Admin",
          role: "ADMIN",
          permissions: [...ROLE_PERMISSIONS.ADMIN],
        },
      },
      ["user:manage"],
    );

    expect(screen.getByText("Protected Admin Content")).toBeInTheDocument();
  });

  it("allows access when at least one requiredAnyPermissions matches and denies when none match", () => {
    renderGuardRoute(
      {
        status: "authenticated",
        accessToken: "partial-staff-jwt",
        user: {
          id: "u-partial",
          email: "catalog@booking.local",
          fullName: "Catalog Editor",
          role: "STAFF",
          permissions: ["provider:manage"],
        },
      },
      [],
      "/admin",
      ["service:manage", "provider:manage"],
    );

    expect(screen.getByText("Protected Admin Content")).toBeInTheDocument();
  });

  it("blocks access when requiredAnyPermissions fails even if requiredPermissions is empty", () => {
    renderGuardRoute(
      {
        status: "authenticated",
        accessToken: "cust-jwt",
        user: {
          id: "u-cust",
          email: "customer@booking.local",
          fullName: "Customer User",
          role: "CUSTOMER",
          permissions: ["service:read"],
        },
      },
      [],
      "/admin",
      ["service:manage", "provider:manage"],
    );

    expect(
      screen.getByRole("heading", { name: "Access restricted" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Service: Manage")).toBeInTheDocument();
    expect(screen.getByText("Provider: Manage")).toBeInTheDocument();
    expect(
      screen.queryByText("Protected Admin Content"),
    ).not.toBeInTheDocument();
  });

  it("blocks access when combined AND/OR requirements fail", () => {
    renderGuardRoute(
      {
        status: "authenticated",
        accessToken: "cust-jwt",
        user: {
          id: "u-cust",
          email: "customer@booking.local",
          fullName: "Customer User",
          role: "CUSTOMER",
          permissions: ["service:read", "service:manage"],
        },
      },
      ["booking:read_all"],
      "/admin",
      ["service:manage", "provider:manage"],
    );

    expect(
      screen.getByRole("heading", { name: "Access restricted" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Protected Admin Content"),
    ).not.toBeInTheDocument();
  });
});
