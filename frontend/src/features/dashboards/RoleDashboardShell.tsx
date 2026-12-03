import { CheckCircle2, Clock3, Shield } from "lucide-react";
import { useAppSelector } from "../../app/hooks";
import { selectCurrentUser } from "../../features/auth/authSlice";
import { formatPermissionLabel, formatRoleLabel } from "../../utils/formatters";

export interface DashboardModuleCard {
  title: string;
  statusLabel: string;
  tone: "live" | "pending";
  description: string;
  endpointOrScope: string;
}

interface RoleDashboardShellProps {
  title: string;
  subtitle: string;
  moduleCards: readonly DashboardModuleCard[];
  policySummaryTitle: string;
  policySummaryItems: readonly string[];
}

/** Shared protected ledger workspace rendering real session claims, granted permissions, and wave readiness. */
export function RoleDashboardShell({
  title,
  subtitle,
  moduleCards,
  policySummaryTitle,
  policySummaryItems,
}: RoleDashboardShellProps) {
  const currentUser = useAppSelector(selectCurrentUser);

  if (!currentUser) {
    return null;
  }

  return (
    <div className="space-y-6 text-left">
      <header className="space-y-1.5">
        <h1 className="text-[26px] leading-[1.2] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
          {title}
        </h1>
        <p className="max-w-[60ch] text-[15px] text-[var(--ink-muted)]">
          {subtitle}
        </p>
      </header>

      <section className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-rule)] pb-3.5">
          <h2 className="text-[19px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
            Authenticated session identity
          </h2>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--accent)]">
            <Shield size={16} strokeWidth={1.75} aria-hidden="true" />
            {formatRoleLabel(currentUser.role)}
          </span>
        </div>

        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="min-w-0 space-y-1">
            <dt className="text-[12px] font-medium text-[var(--ink-muted)]">
              Full name
            </dt>
            <dd className="truncate text-[14px] font-medium text-[var(--ink-primary)]">
              {currentUser.fullName}
            </dd>
          </div>

          <div className="min-w-0 space-y-1">
            <dt className="text-[12px] font-medium text-[var(--ink-muted)]">
              Email address
            </dt>
            <dd className="break-all text-[14px] font-medium text-[var(--ink-primary)]">
              {currentUser.email}
            </dd>
          </div>

          <div className="min-w-0 space-y-1">
            <dt className="text-[12px] font-medium text-[var(--ink-muted)]">
              Account ID
            </dt>
            <dd className="tabular-nums truncate text-[14px] text-[var(--ink-muted)]">
              {currentUser.id}
            </dd>
          </div>

          <div className="min-w-0 space-y-1">
            <dt className="text-[12px] font-medium text-[var(--ink-muted)]">
              Granted scopes
            </dt>
            <dd className="tabular-nums text-[14px] font-semibold text-[var(--ink-primary)]">
              {currentUser.permissions.length}
            </dd>
          </div>
        </dl>

        <div className="mt-5 border-t border-[var(--border-rule)] pt-4">
          <p className="mb-2.5 text-[13px] font-medium text-[var(--ink-primary)]">
            Active permissions from /auth/me
          </p>
          <div className="flex flex-wrap gap-2">
            {currentUser.permissions.map((permission) => (
              <span
                key={permission}
                className="rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] px-2.5 py-1 text-[12px] font-medium text-[var(--ink-primary)]"
              >
                {formatPermissionLabel(permission)}
              </span>
            ))}
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-[19px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          Module readiness
        </h2>

        <div className="grid gap-4 md:grid-cols-3">
          {moduleCards.map((card) => {
            const isLive = card.tone === "live";
            return (
              <article
                key={card.title}
                className="flex flex-col justify-between rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] font-medium ${
                        isLive
                          ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]"
                          : "border-[var(--ochre-border)] bg-[var(--ochre-soft)] text-[var(--ochre)]"
                      }`}
                    >
                      {isLive ? (
                        <CheckCircle2
                          size={16}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      ) : (
                        <Clock3
                          size={16}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      )}
                      {card.statusLabel}
                    </span>
                  </div>

                  <h3 className="text-[16px] font-semibold text-[var(--ink-primary)]">
                    {card.title}
                  </h3>
                  <p className="text-[14px] text-[var(--ink-muted)]">
                    {card.description}
                  </p>
                </div>

                <p className="tabular-nums mt-5 border-t border-[var(--border-rule)] pt-3 text-[12px] font-medium text-[var(--ink-muted)]">
                  {card.endpointOrScope}
                </p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <h2 className="mb-3 text-[19px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          {policySummaryTitle}
        </h2>
        <ul className="list-disc space-y-1.5 pl-5 text-[14px] text-[var(--ink-muted)]">
          {policySummaryItems.map((item) => (
            <li key={item} className="tabular-nums">
              {item}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
