import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { ApiErrorInfo } from "../../api/errors";
import { ApiErrorBanner } from "../../components/ApiErrorBanner";

interface AuthFormShellProps {
  title: string;
  subtitle: string;
  error: ApiErrorInfo | null;
  submitLabel: string;
  submittingLabel: string;
  isSubmitting: boolean;
  isCheckingSession: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  footer: ReactNode;
  children: ReactNode;
}

/** Shared centered max-w-md Ledger card with strictly left-aligned form controls. */
export function AuthFormShell({
  title,
  subtitle,
  error,
  submitLabel,
  submittingLabel,
  isSubmitting,
  isCheckingSession,
  onSubmit,
  footer,
  children,
}: AuthFormShellProps) {
  return (
    <div className="mx-auto w-full max-w-md py-4 sm:py-8">
      <section className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-6 text-left sm:p-8">
        <header className="mb-6 space-y-1.5">
          <h1 className="text-[24px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
            {title}
          </h1>
          <p className="text-[14px] text-[var(--ink-muted)]">{subtitle}</p>
        </header>

        {isCheckingSession && (
          <p className="mb-4 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-subtle)] px-3 py-2 text-[13px] text-[var(--ink-muted)]">
            Checking existing session...
          </p>
        )}

        {error && (
          <div className="mb-5">
            <ApiErrorBanner error={error} />
          </div>
        )}

        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {children}

          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-2 inline-flex min-h-[40px] w-full items-center justify-center rounded-[4px] bg-[var(--accent)] px-4 py-2 text-[14px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? submittingLabel : submitLabel}
          </button>
        </form>

        <div className="mt-6 border-t border-[var(--border-rule)] pt-4 text-[13px] text-[var(--ink-muted)]">
          {footer}
        </div>
      </section>
    </div>
  );
}

interface TextFieldProps {
  id: string;
  label: string;
  type: "text" | "email";
  value: string;
  autoComplete?: string;
  placeholder?: string;
  error?: string;
  onChange: (nextValue: string) => void;
}

export function AuthTextField({
  id,
  label,
  type,
  value,
  autoComplete,
  placeholder,
  error,
  onChange,
}: TextFieldProps) {
  const errorId = error ? `${id}-error` : undefined;

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="block text-[13px] font-medium text-[var(--ink-primary)]"
      >
        {label}
      </label>
      <input
        id={id}
        name={id}
        type={type}
        value={value}
        autoComplete={autoComplete}
        placeholder={placeholder}
        aria-invalid={Boolean(error)}
        aria-describedby={errorId}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-[40px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 py-2 text-[14px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]/70 hover:border-[var(--border-strong)] aria-[invalid=true]:border-[var(--brick)]"
      />
      {error && (
        <p id={errorId} className="text-[12px] text-[var(--brick)]">
          {error}
        </p>
      )}
    </div>
  );
}

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  autoComplete: string;
  helperText?: string;
  error?: string;
  onChange: (nextValue: string) => void;
}

export function AuthPasswordField({
  id,
  label,
  value,
  autoComplete,
  helperText,
  error,
  onChange,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const errorId = error ? `${id}-error` : undefined;
  const helperId = helperText ? `${id}-helper` : undefined;
  const describedBy =
    [helperId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="block text-[13px] font-medium text-[var(--ink-primary)]"
      >
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          value={value}
          autoComplete={autoComplete}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
          className="min-h-[40px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] py-2 pr-10 pl-3 text-[14px] text-[var(--ink-primary)] hover:border-[var(--border-strong)] aria-[invalid=true]:border-[var(--brick)]"
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-[4px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
        >
          {visible ? (
            <EyeOff size={16} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Eye size={16} strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>
      </div>
      {helperText && (
        <p id={helperId} className="text-[12px] text-[var(--ink-muted)]">
          {helperText}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-[12px] text-[var(--brick)]">
          {error}
        </p>
      )}
    </div>
  );
}
