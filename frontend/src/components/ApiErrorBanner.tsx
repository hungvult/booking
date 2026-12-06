import { AlertCircle } from "lucide-react";
import type { ApiErrorInfo } from "../api/errors";

interface ApiErrorBannerProps {
  error: ApiErrorInfo;
  className?: string;
}

/** Displays normalized API errors with Brick Fault styling and progressive disclosure for technical codes. */
export function ApiErrorBanner({ error, className }: ApiErrorBannerProps) {
  return (
    <div
      role="alert"
      className={`rounded-[6px] border border-[var(--brick-border)] border-l-4 border-l-[var(--brick)] bg-[var(--brick-soft)] p-3.5 text-[14px] text-[var(--ink-primary)] ${className ?? ""}`.trim()}
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle
          size={16}
          strokeWidth={1.75}
          aria-hidden="true"
          className="mt-0.5 shrink-0 text-[var(--brick)]"
        />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="font-medium text-[var(--ink-primary)]">
            {error.message}
          </p>

          {error.details.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-4 text-[13px] text-[var(--ink-muted)]">
              {error.details.map((detail, index) => (
                <li key={`${index}-${detail}`}>{detail}</li>
              ))}
            </ul>
          )}

          <details className="pt-0.5 text-[12px] text-[var(--ink-muted)]">
            <summary className="inline-flex cursor-pointer select-none items-center font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)]">
              Details
            </summary>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 rounded-[4px] border border-[var(--brick-border)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[12px] text-[var(--ink-primary)]">
              {error.statusCode !== null && (
                <span className="tabular-nums font-medium text-[var(--ink-primary)]">
                  Status {error.statusCode}
                </span>
              )}
              <span className="tabular-nums font-medium text-[var(--brick)]">
                {error.code}
              </span>
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}
