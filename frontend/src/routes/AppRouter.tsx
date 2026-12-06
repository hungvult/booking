import { Navigate, Route, Routes } from "react-router-dom";
import { PermissionGuard } from "../components/auth/PermissionGuard";
import { ProtectedLayout } from "../components/layouts/ProtectedLayout";
import { PublicLayout } from "../components/layouts/PublicLayout";
import { AdminUsersPage } from "../features/admin/AdminUsersPage";
import { LoginPage } from "../features/auth/LoginPage";
import { RegisterPage } from "../features/auth/RegisterPage";
import { CustomerBookingsPage } from "../features/bookings/CustomerBookingsPage";
import { ServiceDetailPage } from "../features/catalog/ServiceDetailPage";
import { AdminDashboardPage } from "../features/dashboards/AdminDashboardPage";
import { CustomerDashboardPage } from "../features/dashboards/CustomerDashboardPage";
import { DashboardRedirect } from "../features/dashboards/DashboardRedirect";
import { StaffDashboardPage } from "../features/dashboards/StaffDashboardPage";
import { HomePage } from "../features/home/HomePage";
import { StaffBookingsPage } from "../features/staff/StaffBookingsPage";
import { StaffCatalogPage } from "../features/staff/StaffCatalogPage";
import { StaffReportsPage } from "../features/staff/StaffReportsPage";
import { StaffSchedulesPage } from "../features/staff/StaffSchedulesPage";

export function AppRouter() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/services/:id" element={<ServiceDetailPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>

      <Route element={<PermissionGuard />}>
        <Route element={<ProtectedLayout />}>
          <Route path="/dashboard" element={<DashboardRedirect />} />

          <Route
            element={
              <PermissionGuard requiredPermissions={["booking:read_own"]} />
            }
          >
            <Route path="/customer" element={<CustomerDashboardPage />} />
            <Route
              path="/customer/bookings"
              element={<CustomerBookingsPage />}
            />
          </Route>

          <Route
            element={
              <PermissionGuard requiredPermissions={["booking:read_all"]} />
            }
          >
            <Route path="/staff" element={<StaffDashboardPage />} />
            <Route path="/staff/bookings" element={<StaffBookingsPage />} />
          </Route>

          <Route
            element={<PermissionGuard requiredPermissions={["report:read"]} />}
          >
            <Route path="/staff/reports" element={<StaffReportsPage />} />
          </Route>

          <Route
            element={
              <PermissionGuard
                requiredAnyPermissions={["service:manage", "provider:manage"]}
              />
            }
          >
            <Route path="/staff/catalog" element={<StaffCatalogPage />} />
          </Route>

          <Route
            element={
              <PermissionGuard requiredPermissions={["schedule:manage"]} />
            }
          >
            <Route path="/staff/schedules" element={<StaffSchedulesPage />} />
          </Route>

          <Route
            element={<PermissionGuard requiredPermissions={["user:manage"]} />}
          >
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route path="/admin/users" element={<AdminUsersPage />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
