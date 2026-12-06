import { Link } from "react-router-dom";
import { useAppSelector } from "../../app/hooks";
import {
  selectCurrentUser,
  selectSessionStatus,
} from "../../features/auth/authSlice";
import { resolveRoleHomePath } from "../../features/auth/authUtils";
import { formatVnd } from "../../utils/formatters";

export function HomePage() {
  const status = useAppSelector(selectSessionStatus);
  const currentUser = useAppSelector(selectCurrentUser);

  const workspacePath = currentUser
    ? resolveRoleHomePath(currentUser.role, currentUser.permissions)
    : "/login";

  return (
    <div id="overview" className="space-y-6 text-left">
      <section className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-6 sm:p-8">
        <div className="max-w-[60ch] space-y-3">
          <h1 className="text-[clamp(28px,4vw,38px)] leading-[1.15] font-semibold tracking-[-0.025em] text-[var(--ink-primary)]">
            Book trusted local services
          </h1>
          <p className="text-[15px] leading-[1.5] text-[var(--ink-muted)]">
            Browse open times, compare prices, and reserve your spot.
          </p>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          {status === "authenticated" && currentUser ? (
            <Link
              to={workspacePath}
              className="inline-flex min-h-[40px] items-center rounded-[4px] bg-[var(--accent)] px-4 text-[14px] font-medium text-white hover:bg-[var(--accent-hover)]"
            >
              Open workspace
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
                Create account
              </Link>
            </>
          )}
        </div>
      </section>

      <section className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <details>
          <summary className="cursor-pointer select-none text-[15px] font-semibold text-[var(--ink-primary)] hover:text-[var(--accent)]">
            Cancellation policy
          </summary>

          <div className="mt-4 grid gap-4 border-t border-[var(--border-rule)] pt-4 md:grid-cols-3">
            <div className="rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] p-4">
              <p className="text-[13px] font-medium text-[var(--ink-primary)]">
                Before confirmation
              </p>
              <p className="tabular-nums mt-1 text-[20px] font-semibold text-[var(--accent)]">
                {formatVnd(0)}
              </p>
              <p className="mt-1 text-[13px] text-[var(--ink-muted)]">
                Free while your request awaits confirmation.
              </p>
            </div>

            <div className="rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] p-4">
              <p className="text-[13px] font-medium text-[var(--ink-primary)]">
                24 hours or more ahead
              </p>
              <p className="tabular-nums mt-1 text-[20px] font-semibold text-[var(--accent)]">
                {formatVnd(0)}
              </p>
              <p className="mt-1 text-[13px] text-[var(--ink-muted)]">
                Free when cancelling at least 24 hours before start time.
              </p>
            </div>

            <div className="rounded-[4px] border border-[var(--ochre-border)] bg-[var(--ochre-soft)] p-4">
              <p className="text-[13px] font-medium text-[var(--ink-primary)]">
                Within 24 hours
              </p>
              <p className="tabular-nums mt-1 text-[20px] font-semibold text-[var(--ochre)]">
                50% ({formatVnd(75000)} per {formatVnd(150000)})
              </p>
              <p className="mt-1 text-[13px] text-[var(--ink-muted)]">
                Half-price fee applies inside 24 hours of start time.
              </p>
            </div>
          </div>
        </details>
      </section>
    </div>
  );
}
