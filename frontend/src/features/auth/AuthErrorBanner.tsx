import { AlertCircle } from "lucide-react";
import type { ApiErrorInfo } from "../../api/errors";

interface AuthErrorBannerProps {
  error: ApiErrorInfo;
}

/** Displays Spec §4.4 API errors with Brick Fault surface styling and no HTML injection. */
export function AuthErrorBanner({ error }: AuthErrorBannerProps) {
  return (
    <div
      role="alert"
      className="rounded-[6px] border border-[var(--brick-border)] border-l-4 border-l-[var(--brick)] bg-[var(--brick-soft)] p-3.5 text-[14px] text-[var(--ink-primary)]"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle
          size={16}
          strokeWidth={1.75}
          aria-hidden="true"
          className="mt-0.5 shrink-0 text-[var(--brick)]"
        />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium text-[var(--ink-primary)]">
              {error.message}
            </p>
            <span className="tabular-nums rounded-[4px] border border-[var(--brick-border)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[12px] font-medium text-[var(--brick)]">
              {error.statusCode !== null ? `HTTP ${error.statusCode} ` : ""}
              {error.code}
            </span>
          </div>
          {error.details.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-4 text-[13px] text-[var(--ink-muted)]">
              {error.details.map((detail, index) => (
                <li key={`${index}-${detail}`}>{detail}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
