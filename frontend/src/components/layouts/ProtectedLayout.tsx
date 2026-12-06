import {
  BarChart3,
  Briefcase,
  CalendarCheck2,
  CalendarClock,
  ClipboardCheck,
  ClipboardList,
  Layers,
  LogOut,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAppDispatch, useAppSelector } from "../../app/hooks";
import {
  logoutUser,
  selectCurrentUser,
  selectIsAuthSubmitting,
} from "../../features/auth/authSlice";
import {
  hasAllPermissions,
  hasAnyPermission,
} from "../../features/auth/authUtils";
import {
  getWorkspacePageTitle,
  WORKSPACE_NAV_ITEMS,
} from "../../routes/navigation";
import type { WorkspaceNavItem } from "../../routes/navigation";
import { formatRoleLabel } from "../../utils/formatters";
import { WorkspaceShell } from "./WorkspaceShell";
import type {
  WorkspaceShellNavItem,
  WorkspaceShellNavSection,
} from "./WorkspaceShell";

function renderNavIcon(itemId: WorkspaceNavItem["id"]) {
  if (itemId === "customer") {
    return <CalendarCheck2 size={16} strokeWidth={1.75} aria-hidden="true" />;
  }
  if (itemId === "customer-bookings") {
    return <ClipboardList size={16} strokeWidth={1.75} aria-hidden="true" />;
  }
  if (itemId === "staff") {
    return <Briefcase size={16} strokeWidth={1.75} aria-hidden="true" />;
  }
  if (itemId === "staff-catalog") {
    return <Layers size={16} strokeWidth={1.75} aria-hidden="true" />;
  }
  if (itemId === "staff-schedules") {
    return <CalendarClock size={16} strokeWidth={1.75} aria-hidden="true" />;
  }
  if (itemId === "staff-bookings") {
    return <ClipboardCheck size={16} strokeWidth={1.75} aria-hidden="true" />;
  }
  if (itemId === "staff-reports") {
    return <BarChart3 size={16} strokeWidth={1.75} aria-hidden="true" />;
  }
  if (itemId === "admin") {
    return <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" />;
  }
  return <Users size={16} strokeWidth={1.75} aria-hidden="true" />;
}

/** Authenticated workspace shell delegating drawer, topbar, and sidebar chrome to `WorkspaceShell`. */
export function ProtectedLayout() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const currentUser = useAppSelector(selectCurrentUser);
  const isSubmitting = useAppSelector(selectIsAuthSubmitting);

  const groupedSections = new Map<string, WorkspaceShellNavItem[]>();
  for (const item of WORKSPACE_NAV_ITEMS) {
    const passesAll = hasAllPermissions(
      currentUser?.permissions,
      item.requiredPermissions,
    );
    const passesAny = hasAnyPermission(
      currentUser?.permissions,
      item.requiredAnyPermissions,
    );
    if (!passesAll || !passesAny) {
      continue;
    }

    const sectionItems = groupedSections.get(item.section) ?? [];
    sectionItems.push({
      id: item.id,
      label: item.label,
      to: item.to,
      end: item.end,
      icon: renderNavIcon(item.id),
    });
    groupedSections.set(item.section, sectionItems);
  }

  const navSections: WorkspaceShellNavSection[] = Array.from(
    groupedSections.entries(),
  ).map(([section, items]) => ({
    section,
    items,
  }));

  const pageTitle = getWorkspacePageTitle(location.pathname);

  const handleLogout = async () => {
    await dispatch(logoutUser());
    navigate("/login", { replace: true });
  };

  const headerActions = currentUser ? (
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
  ) : undefined;

  return (
    <WorkspaceShell
      sidebarAriaLabel="Workspace navigation"
      navSections={navSections}
      pageTitle={pageTitle}
      headerActions={headerActions}
    />
  );
}
