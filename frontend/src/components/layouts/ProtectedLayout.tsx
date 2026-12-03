import {
  Briefcase,
  CalendarCheck2,
  LogOut,
  Menu,
  ShieldCheck,
  Store,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import {
  logoutUser,
  selectCurrentUser,
  selectIsAuthSubmitting,
} from "../../features/auth/authSlice";
import { hasAllPermissions } from "../../features/auth/authUtils";
import {
  getWorkspacePageTitle,
  WORKSPACE_NAV_ITEMS,
} from "../../routes/navigation";
import type { WorkspaceNavItem } from "../../routes/navigation";
import { formatRoleLabel } from "../../utils/formatters";
import { BrandMark } from "../BrandMark";

function renderNavIcon(itemId: WorkspaceNavItem["id"]) {
  if (itemId === "customer") {
    return <CalendarCheck2 size={16} strokeWidth={1.75} aria-hidden="true" />;
  }
  if (itemId === "staff") {
    return <Briefcase size={16} strokeWidth={1.75} aria-hidden="true" />;
  }
  return <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" />;
}

export function ProtectedLayout() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const currentUser = useAppSelector(selectCurrentUser);
  const isSubmitting = useAppSelector(selectIsAuthSubmitting);
  const [openedForPath, setOpenedForPath] = useState<string | null>(null);
  const drawerOpen = openedForPath === location.pathname;

  useEffect(() => {
    if (!drawerOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenedForPath(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [drawerOpen]);

  const allowedNavItems = WORKSPACE_NAV_ITEMS.filter((item) =>
    hasAllPermissions(currentUser?.permissions, item.requiredPermissions),
  );
  const pageTitle = getWorkspacePageTitle(location.pathname);

  const handleLogout = async () => {
    await dispatch(logoutUser());
    navigate("/login", { replace: true });
  };

  return (
    <div className="flex min-h-screen bg-[var(--bg-ground)] text-[var(--ink-primary)]">
      {drawerOpen && (
        <div
          aria-hidden="true"
          onClick={() => setOpenedForPath(null)}
          className="fixed inset-0 z-30 bg-[#141F1A]/20 min-[961px]:hidden"
        />
      )}

      <aside
        id="workspace-sidebar"
        aria-label="Workspace navigation"
        className={`fixed inset-y-0 left-0 z-40 flex w-[240px] shrink-0 flex-col border-r border-[var(--border-rule)] bg-[var(--bg-surface)] transition-transform min-[961px]:visible min-[961px]:pointer-events-auto min-[961px]:static min-[961px]:translate-x-0 ${
          drawerOpen
            ? "visible pointer-events-auto translate-x-0"
            : "max-[960px]:invisible max-[960px]:pointer-events-none -translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[var(--border-rule)] px-4">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 text-[16px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]"
          >
            <BrandMark size={20} />
            <span>Booking</span>
          </Link>

          <button
            type="button"
            onClick={() => setOpenedForPath(null)}
            aria-label="Close navigation"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[4px] text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] min-[961px]:hidden"
          >
            <X size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <nav className="flex-1 space-y-5 px-3 py-5 text-left">
          {allowedNavItems.map((item) => (
            <div key={item.id} className="space-y-1.5">
              <p className="px-2.5 text-[12px] font-medium text-[var(--ink-muted)]">
                {item.section}
              </p>
              <NavLink
                to={item.to}
                className={({ isActive }) =>
                  `flex min-h-[38px] items-center gap-2.5 rounded-[4px] px-2.5 text-[14px] font-medium transition-colors ${
                    isActive
                      ? "border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "border border-transparent text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
                  }`
                }
              >
                {renderNavIcon(item.id)}
                <span>{item.label}</span>
              </NavLink>
            </div>
          ))}
        </nav>

        <div className="border-t border-[var(--border-rule)] p-3">
          <Link
            to="/"
            className="flex min-h-[38px] items-center gap-2.5 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
          >
            <Store size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>Back to storefront</span>
          </Link>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-[var(--border-rule)] bg-[var(--bg-surface)]">
          <div className="flex min-h-16 flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  setOpenedForPath((prev) =>
                    prev === location.pathname ? null : location.pathname,
                  )
                }
                aria-label="Open navigation"
                aria-controls="workspace-sidebar"
                aria-expanded={drawerOpen}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] min-[961px]:hidden"
              >
                <Menu size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>

              <p className="truncate text-[14px] font-medium text-[var(--ink-muted)]">
                {pageTitle}
              </p>
            </div>

            {currentUser && (
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--accent)]">
                  {formatRoleLabel(currentUser.role)}
                </span>

                <span className="hidden max-w-[180px] truncate text-[13px] font-medium text-[var(--ink-primary)] sm:inline">
                  {currentUser.fullName}
                </span>

                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => void handleLogout()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] disabled:opacity-60"
                >
                  <LogOut size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="w-full min-w-0 flex-1 px-4 py-6 sm:px-6 sm:py-8">
          <div className="mx-auto w-full min-w-0 max-w-[1040px]">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
