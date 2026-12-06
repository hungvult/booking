import { ShieldAlert, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Link, Navigate, Outlet, useLocation } from "react-router-dom";
import { useAppSelector } from "../../app/hooks";
import {
  selectCurrentUser,
  selectSessionStatus,
} from "../../features/auth/authSlice";
import type { Permission } from "../../features/auth/authTypes";
import {
  hasAllPermissions,
  hasAnyPermission,
  resolveRoleHomePath,
  sanitizeRedirectTarget,
} from "../../features/auth/authUtils";
import { formatPermissionLabel, formatRoleLabel } from "../../utils/formatters";

interface PermissionGuardProps {
  requiredPermissions?: readonly Permission[];
  requiredAnyPermissions?: readonly Permission[];
  children?: ReactNode;
}

/** Enforces authenticated session hydration and fine-grained RBAC permissions fail-closed. */
export function PermissionGuard({
  requiredPermissions,
  requiredAnyPermissions,
  children,
}: PermissionGuardProps) {
  const location = useLocation();
  const status = useAppSelector(selectSessionStatus);
  const currentUser = useAppSelector(selectCurrentUser);

  if (status === "idle" || status === "checking") {
    return (
      <div className="mx-auto max-w-lg py-10">
        <div
          role="status"
          aria-live="polite"
          className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-6 text-left"
        >
          <div className="flex items-start gap-3">
            <ShieldCheck
              size={20}
              strokeWidth={1.75}
              aria-hidden="true"
              className="mt-0.5 shrink-0 text-[var(--accent)]"
            />
            <div className="space-y-2">
              <p className="text-[15px] font-semibold text-[var(--ink-primary)]">
                Checking session permissions
              </p>
              <p className="text-[14px] text-[var(--ink-muted)]">
                Verifying your active credentials before loading workspace
                controls.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (status !== "authenticated" || !currentUser) {
    const safeFrom = sanitizeRedirectTarget(
      `${location.pathname}${location.search}${location.hash}`,
    );
    return (
      <Navigate
        to="/login"
        state={safeFrom ? { from: safeFrom } : undefined}
        replace
      />
    );
  }

  const missingAll =
    Boolean(requiredPermissions && requiredPermissions.length > 0) &&
    !hasAllPermissions(currentUser.permissions, requiredPermissions);
  const missingAny =
    Boolean(requiredAnyPermissions && requiredAnyPermissions.length > 0) &&
    !hasAnyPermission(currentUser.permissions, requiredAnyPermissions);

  if (missingAll || missingAny) {
    const homePath = resolveRoleHomePath(
      currentUser.role,
      currentUser.permissions,
    );
    const homeLabel = formatRoleLabel(currentUser.role);

    return (
      <section
        role="region"
        aria-label="Access restricted"
        className="rounded-[6px] border border-[var(--brick-border)] border-l-4 border-l-[var(--brick)] bg-[var(--bg-surface)] p-6 text-left"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-rule)] pb-4">
          <div className="flex items-center gap-2.5">
            <ShieldAlert
              size={20}
              strokeWidth={1.75}
              aria-hidden="true"
              className="shrink-0 text-[var(--brick)]"
            />
            <h1 className="text-[20px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
              Access restricted
            </h1>
          </div>
          <span className="tabular-nums rounded-[4px] border border-[var(--brick-border)] bg-[var(--brick-soft)] px-2 py-0.5 text-[12px] font-medium text-[var(--brick)]">
            HTTP 403
          </span>
        </div>

        <div className="mt-4 space-y-4 text-[14px]">
          <p className="max-w-[60ch] text-[var(--ink-muted)]">
            Signed in as {currentUser.fullName} ({homeLabel}). Your current role
            does not include the permissions required to open{" "}
            <span className="tabular-nums font-medium text-[var(--ink-primary)]">
              {location.pathname}
            </span>
            .
          </p>

          {requiredPermissions && requiredPermissions.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[13px] font-medium text-[var(--ink-primary)]">
                Required permissions
              </p>
              <div className="flex flex-wrap gap-2">
                {requiredPermissions.map((permission) => (
                  <span
                    key={permission}
                    className="rounded-[4px] border border-[var(--brick-border)] bg-[var(--brick-soft)] px-2.5 py-1 text-[12px] font-medium text-[var(--brick)]"
                  >
                    {formatPermissionLabel(permission)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {requiredAnyPermissions && requiredAnyPermissions.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[13px] font-medium text-[var(--ink-primary)]">
                Any of these permissions
              </p>
              <div className="flex flex-wrap gap-2">
                {requiredAnyPermissions.map((permission) => (
                  <span
                    key={permission}
                    className="rounded-[4px] border border-[var(--brick-border)] bg-[var(--brick-soft)] px-2.5 py-1 text-[12px] font-medium text-[var(--brick)]"
                  >
                    {formatPermissionLabel(permission)}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              to={homePath}
              className="inline-flex min-h-[38px] items-center rounded-[4px] bg-[var(--accent)] px-4 text-[14px] font-medium text-white hover:bg-[var(--accent-hover)]"
            >
              Return to {homeLabel} workspace
            </Link>
            <Link
              to="/"
              className="inline-flex min-h-[38px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-4 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
            >
              Back to storefront
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return <>{children ?? <Outlet />}</>;
}
