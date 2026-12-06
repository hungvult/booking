import { CheckCircle2, Clock3 } from "lucide-react";
import { Link } from "react-router-dom";
import { useAppSelector } from "../../app/hooks";
import { selectCurrentUser } from "../../features/auth/authSlice";
import { formatPermissionLabel, formatRoleLabel } from "../../utils/formatters";

export interface DashboardActionCard {
  title: string;
  description: string;
  tone: "live" | "pending";
  statusLabel: string;
  to?: string;
  actionLabel?: string;
}

interface RoleDashboardShellProps {
  title: string;
  subtitle: string;
  actionCards: readonly DashboardActionCard[];
  notesTitle: string;
  notesItems: readonly string[];
}

/** Shared workspace shell with action-first cards and progressive account disclosure. */
export function RoleDashboardShell({
  title,
  subtitle,
  actionCards,
  notesTitle,
  notesItems,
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

      <section className="grid gap-4 md:grid-cols-3">
        {actionCards.map((card) => {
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
                      <Clock3 size={16} strokeWidth={1.75} aria-hidden="true" />
                    )}
                    {card.statusLabel}
                  </span>
                </div>

                <h2 className="text-[16px] font-semibold text-[var(--ink-primary)]">
                  {card.title}
                </h2>
                <p className="text-[14px] text-[var(--ink-muted)]">
                  {card.description}
                </p>
              </div>

              <div className="mt-5 border-t border-[var(--border-rule)] pt-3">
                {card.to && card.actionLabel ? (
                  <Link
                    to={card.to}
                    className="inline-flex min-h-[38px] items-center rounded-[4px] bg-[var(--accent)] px-3.5 text-[14px] font-medium text-white hover:bg-[var(--accent-hover)]"
                  >
                    {card.actionLabel}
                  </Link>
                ) : (
                  <span className="text-[13px] font-medium text-[var(--ink-muted)]">
                    {card.statusLabel}
                  </span>
                )}
              </div>
            </article>
          );
        })}
      </section>

      <section className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <h2 className="mb-3 text-[19px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
          {notesTitle}
        </h2>
        <ul className="list-disc space-y-1.5 pl-5 text-[14px] text-[var(--ink-muted)]">
          {notesItems.map((item) => (
            <li key={item} className="tabular-nums">
              {item}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <details>
          <summary className="cursor-pointer select-none text-[15px] font-semibold text-[var(--ink-primary)] hover:text-[var(--accent)]">
            Account details
          </summary>

          <div className="mt-4 space-y-4 border-t border-[var(--border-rule)] pt-4">
            <dl className="grid gap-4 sm:grid-cols-3">
              <div className="min-w-0 space-y-1">
                <dt className="text-[12px] font-medium text-[var(--ink-muted)]">
                  Name
                </dt>
                <dd className="truncate text-[14px] font-medium text-[var(--ink-primary)]">
                  {currentUser.fullName}
                </dd>
              </div>

              <div className="min-w-0 space-y-1">
                <dt className="text-[12px] font-medium text-[var(--ink-muted)]">
                  Email
                </dt>
                <dd className="break-all text-[14px] font-medium text-[var(--ink-primary)]">
                  {currentUser.email}
                </dd>
              </div>

              <div className="min-w-0 space-y-1">
                <dt className="text-[12px] font-medium text-[var(--ink-muted)]">
                  Role
                </dt>
                <dd className="text-[14px] font-medium text-[var(--ink-primary)]">
                  {formatRoleLabel(currentUser.role)}
                </dd>
              </div>
            </dl>

            <div className="space-y-2 border-t border-[var(--border-rule)] pt-4">
              <p className="text-[13px] font-medium text-[var(--ink-primary)]">
                Access summary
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
          </div>
        </details>
      </section>
    </div>
  );
}
