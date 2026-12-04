import { CalendarClock, Lock, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { useAppSelector } from "../../app/hooks";
import {
  selectCurrentUser,
  selectSessionStatus,
} from "../../features/auth/authSlice";
import { ROLE_PERMISSIONS } from "../../features/auth/authTypes";
import { resolveRoleHomePath } from "../../features/auth/authUtils";
import { formatRoleLabel, formatVnd } from "../../utils/formatters";

const WORKSPACE_SUMMARIES = [
  {
    role: "CUSTOMER" as const,
    route: "/customer",
    title: "Customer workspace",
    summary:
      "Inspect your authenticated session, granted reservation scopes, and upcoming self-service booking modules.",
    permissionsCount: ROLE_PERMISSIONS.CUSTOMER.length,
  },
  {
    role: "STAFF" as const,
    route: "/staff",
    title: "Staff workspace",
    summary:
      "Operations shell for service management, provider schedules, booking processing, and utilization reports.",
    permissionsCount: ROLE_PERMISSIONS.STAFF.length,
  },
  {
    role: "ADMIN" as const,
    route: "/admin",
    title: "Admin workspace",
    summary:
      "Full platform governance combining staff operations permissions with user lifecycle and role control.",
    permissionsCount: ROLE_PERMISSIONS.ADMIN.length,
  },
];

export function HomePage() {
  const status = useAppSelector(selectSessionStatus);
  const currentUser = useAppSelector(selectCurrentUser);

  const workspacePath = currentUser
    ? resolveRoleHomePath(currentUser.role, currentUser.permissions)
    : "/login";

  return (
    <div className="space-y-8 text-left">
      <section className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-6 sm:p-8">
        <div className="max-w-[60ch] space-y-4">
          <h1 className="text-[clamp(28px,4vw,38px)] leading-[1.15] font-semibold tracking-[-0.025em] text-[var(--ink-primary)]">
            Schedule services and manage availability cleanly
          </h1>
          <p className="text-[15px] leading-[1.5] text-[var(--ink-muted)]">
            Booking provides a single reservation ledger for shared and
            exclusive service slots priced in VND. Sign in or register a
            customer account to test live session rotation and
            permission-guarded role workspaces.
          </p>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          {status === "authenticated" && currentUser ? (
            <Link
              to={workspacePath}
              className="inline-flex min-h-[40px] items-center rounded-[4px] bg-[var(--accent)] px-4 text-[14px] font-medium text-white hover:bg-[var(--accent-hover)]"
            >
              Open {formatRoleLabel(currentUser.role)} workspace
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="inline-flex min-h-[40px] items-center rounded-[4px] bg-[var(--accent)] px-4 text-[14px] font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                Sign in
              </Link>
              <Link
                to="/register"
                className="inline-flex min-h-[40px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-4 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
              >
                Create customer account
              </Link>
            </>
          )}
        </div>

        <div className="mt-6 grid gap-3 border-t border-[var(--border-rule)] pt-5 sm:grid-cols-2">
          <div className="flex items-start gap-2.5 text-[13px]">
            <ShieldCheck
              size={16}
              strokeWidth={1.75}
              aria-hidden="true"
              className="mt-0.5 shrink-0 text-[var(--accent)]"
            />
            <div>
              <p className="font-medium text-[var(--ink-primary)]">
                Wave 3 authentication active
              </p>
              <p className="text-[var(--ink-muted)]">
                {status === "authenticated" && currentUser
                  ? `Signed in as ${currentUser.fullName} (${currentUser.email})`
                  : "In-memory access token plus HTTP-only refresh cookie session recovery."}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 text-[13px]">
            <CalendarClock
              size={16}
              strokeWidth={1.75}
              aria-hidden="true"
              className="mt-0.5 shrink-0 text-[var(--ochre)]"
            />
            <div>
              <p className="font-medium text-[var(--ink-primary)]">
                Public catalog and live slots pending Wave 4
              </p>
              <p className="text-[var(--ink-muted)]">
                Catalog browsing and booking endpoints activate once Wave 4
                domain modules are shipped.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section id="role-architecture" className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-[19px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
            Permission-guarded workspaces
          </h2>
          <p className="max-w-[60ch] text-[14px] text-[var(--ink-muted)]">
            Every protected route validates authenticated session claims and
            granted permissions before rendering its workspace shell.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {WORKSPACE_SUMMARIES.map((item) => {
            const isActiveRole = currentUser?.role === item.role;
            return (
              <article
                key={item.role}
                className="flex flex-col justify-between rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center rounded-full border border-[var(--border-rule)] bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--ink-primary)]">
                      {formatRoleLabel(item.role)}
                    </span>
                    <span className="tabular-nums text-[12px] text-[var(--ink-muted)]">
                      {item.permissionsCount} scopes
                    </span>
                  </div>
                  <h3 className="text-[16px] font-semibold text-[var(--ink-primary)]">
                    {item.title}
                  </h3>
                  <p className="text-[14px] text-[var(--ink-muted)]">
                    {item.summary}
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-[var(--border-rule)] pt-3.5 text-[13px]">
                  <span className="tabular-nums font-medium text-[var(--ink-muted)]">
                    {item.route}
                  </span>
                  <Link
                    to={item.route}
                    className="inline-flex items-center gap-1 font-medium text-[var(--accent)] hover:text-[var(--accent-hover)] hover:underline"
                  >
                    <Lock size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span>{isActiveRole ? "Open" : "Inspect"}</span>
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section
        id="scheduling-rules"
        className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-6"
      >
        <div className="mb-4 space-y-1">
          <h2 className="text-[19px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
            Scheduling and VND cancellation policy
          </h2>
          <p className="max-w-[60ch] text-[14px] text-[var(--ink-muted)]">
            Fixed single-slot quantity per booking with deterministic fee rules
            in Vietnamese đồng.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] p-4">
            <p className="text-[13px] font-medium text-[var(--ink-primary)]">
              Pending cancellation
            </p>
            <p className="tabular-nums mt-1 text-[20px] font-semibold text-[var(--accent)]">
              {formatVnd(0)}
            </p>
            <p className="mt-1 text-[13px] text-[var(--ink-muted)]">
              Zero fee (0%) while reservation remains in PENDING state.
            </p>
          </div>

          <div className="rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] p-4">
            <p className="text-[13px] font-medium text-[var(--ink-primary)]">
              Early confirmed notice (24h+)
            </p>
            <p className="tabular-nums mt-1 text-[20px] font-semibold text-[var(--accent)]">
              {formatVnd(0)}
            </p>
            <p className="mt-1 text-[13px] text-[var(--ink-muted)]">
              Zero fee (0%) when cancelling confirmed bookings 24 hours or more
              ahead.
            </p>
          </div>

          <div className="rounded-[4px] border border-[var(--ochre-border)] bg-[var(--ochre-soft)] p-4">
            <p className="text-[13px] font-medium text-[var(--ink-primary)]">
              Late confirmed cancellation (&lt; 24h)
            </p>
            <p className="tabular-nums mt-1 text-[20px] font-semibold text-[var(--ochre)]">
              50% ({formatVnd(75000)} per {formatVnd(150000)})
            </p>
            <p className="mt-1 text-[13px] text-[var(--ink-muted)]">
              Half-price cancellation fee applies inside 24 hours of slot start.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
