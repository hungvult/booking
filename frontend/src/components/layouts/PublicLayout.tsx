import { LogIn, LogOut, UserCheck, UserPlus } from "lucide-react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import {
  logoutUser,
  selectCurrentUser,
  selectIsAuthSubmitting,
  selectSessionStatus,
} from "../../features/auth/authSlice";
import { resolveRoleHomePath } from "../../features/auth/authUtils";
import { formatRoleLabel } from "../../utils/formatters";
import { BrandMark } from "../BrandMark";

export function PublicLayout() {
  const dispatch = useAppDispatch();
  const location = useLocation();
  const status = useAppSelector(selectSessionStatus);
  const currentUser = useAppSelector(selectCurrentUser);
  const isSubmitting = useAppSelector(selectIsAuthSubmitting);

  const isAuthRoute =
    location.pathname === "/login" || location.pathname === "/register";
  const workspacePath = currentUser
    ? resolveRoleHomePath(currentUser.role, currentUser.permissions)
    : "/customer";

  const handleLogout = () => {
    void dispatch(logoutUser());
  };

  return (
    <div className="min-h-screen bg-[var(--bg-ground)] text-[var(--ink-primary)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-rule)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex min-h-16 max-w-[1152px] flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
          <div className="flex items-center gap-6">
            <Link
              to="/"
              className="inline-flex items-center gap-2.5 text-[16px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]"
            >
              <BrandMark size={20} />
              <span>Booking</span>
            </Link>

            {!isAuthRoute && (
              <nav
                aria-label="Storefront navigation"
                className="hidden items-center gap-4 text-[14px] text-[var(--ink-muted)] sm:flex"
              >
                <Link
                  to="/"
                  className="font-medium text-[var(--ink-primary)] hover:text-[var(--accent)]"
                >
                  Overview
                </Link>
                <a
                  href="#role-architecture"
                  className="hover:text-[var(--ink-primary)]"
                >
                  Workspaces
                </a>
                <a
                  href="#scheduling-rules"
                  className="hover:text-[var(--ink-primary)]"
                >
                  Policies
                </a>
              </nav>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {isAuthRoute && (
              <Link
                to="/"
                className="inline-flex min-h-[38px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
              >
                Back to storefront
              </Link>
            )}

            {status === "checking" && (
              <span className="text-[13px] text-[var(--ink-muted)]">
                Checking session...
              </span>
            )}

            {status === "authenticated" && currentUser && (
              <>
                <div className="hidden items-center gap-2 sm:flex">
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--accent)]">
                    <UserCheck
                      size={16}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    {formatRoleLabel(currentUser.role)}
                  </span>
                  <span className="max-w-[160px] truncate text-[13px] font-medium text-[var(--ink-primary)]">
                    {currentUser.fullName}
                  </span>
                </div>

                <Link
                  to={workspacePath}
                  className="inline-flex min-h-[38px] items-center rounded-[4px] bg-[var(--accent)] px-3.5 text-[14px] font-medium text-white hover:bg-[var(--accent-hover)]"
                >
                  Open workspace
                </Link>

                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleLogout}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] disabled:opacity-60"
                >
                  <LogOut size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </>
            )}

            {status !== "authenticated" && status !== "checking" && (
              <>
                {location.pathname !== "/login" && (
                  <Link
                    to="/login"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3.5 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                  >
                    <LogIn size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span>Sign in</span>
                  </Link>
                )}

                {location.pathname !== "/register" && (
                  <Link
                    to="/register"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[4px] bg-[var(--accent)] px-3.5 text-[14px] font-medium text-white hover:bg-[var(--accent-hover)]"
                  >
                    <UserPlus size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span>Create account</span>
                  </Link>
                )}
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto min-w-0 max-w-[1152px] px-4 py-8 sm:px-6 sm:py-10">
        <Outlet />
      </main>
    </div>
  );
}
