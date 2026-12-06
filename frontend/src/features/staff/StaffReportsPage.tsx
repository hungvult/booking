import { useEffect, useMemo, useState } from "react";
import { extractApiError } from "../../api/errors";
import type { ApiErrorInfo } from "../../api/errors";
import { ApiErrorBanner } from "../../components/ApiErrorBanner";
import { InfoTip } from "../../components/InfoTip";
import { StatusBadge } from "../../components/StatusBadge";
import { formatVnd } from "../../utils/formatters";
import { getBookingsReport } from "../bookings/bookingApi";
import {
  buildValidatedUtcRange,
  getUtcDateRangePreset,
} from "../bookings/bookingPolicyUtils";
import type { UtcRangePreset } from "../bookings/bookingPolicyUtils";
import type { BookingsReportResponse } from "../bookings/bookingTypes";

interface PresetOption {
  id: UtcRangePreset;
  label: string;
}

const REPORT_PRESETS: readonly PresetOption[] = [
  { id: "last7Days", label: "Last 7 days" },
  { id: "last30Days", label: "Last 30 days" },
  { id: "thisMonthUtc", label: "This month (UTC)" },
  { id: "allTime", label: "All time" },
];

interface ReportFetchState {
  key: string;
  data: BookingsReportResponse | null;
  error: ApiErrorInfo | null;
}

/** Operational booking totals, status breakdown, and UTC monthly revenue report. */
export function StaffReportsPage() {
  const [activePreset, setActivePreset] = useState<UtcRangePreset | null>(
    "allTime",
  );
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [reloadTick, setReloadTick] = useState(0);
  const [fetchState, setFetchState] = useState<ReportFetchState | null>(null);

  const validatedRange = useMemo(
    () => buildValidatedUtcRange(fromDate, toDate),
    [fromDate, toDate],
  );

  const queryKey =
    validatedRange.error === null
      ? JSON.stringify({
          from: validatedRange.from ?? null,
          to: validatedRange.to ?? null,
          reloadTick,
        })
      : null;

  useEffect(() => {
    if (!queryKey) {
      return;
    }

    let cancelled = false;

    void getBookingsReport({
      from: validatedRange.from,
      to: validatedRange.to,
    })
      .then((data) => {
        if (cancelled) {
          return;
        }
        setFetchState({
          key: queryKey,
          data,
          error: null,
        });
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        setFetchState({
          key: queryKey,
          data: null,
          error: extractApiError(error),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [queryKey, validatedRange.from, validatedRange.to]);

  const isLoading = queryKey !== null && fetchState?.key !== queryKey;
  const activeData =
    queryKey !== null && fetchState?.key === queryKey ? fetchState : null;
  const report = activeData?.data ?? null;
  const loadError = activeData?.error ?? null;

  const applyPreset = (preset: UtcRangePreset) => {
    const nextRange = getUtcDateRangePreset(preset, Date.now());
    setActivePreset(preset);
    setFromDate(nextRange.fromDate);
    setToDate(nextRange.toDate);
  };

  return (
    <div className="space-y-6 text-left">
      <div className="space-y-1.5">
        <h1 className="text-[26px] leading-[1.2] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
          Reports
        </h1>
        <p className="max-w-[60ch] text-[15px] text-[var(--ink-muted)]">
          Track booking volume, cancellation fees, and net revenue by date.
        </p>
      </div>

      <section
        aria-label="Report date range"
        className="space-y-4 rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {REPORT_PRESETS.map((preset) => {
              const isActive = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => applyPreset(preset.id)}
                  className={`inline-flex min-h-[36px] items-center rounded-[4px] border px-3 text-[13px] font-medium ${
                    isActive
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "border-[var(--border-rule)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--ink-muted)]">
            <span>UTC booking date</span>
            <InfoTip label="Date range help" align="right">
              Metrics aggregate by the booking date (UTC) when each reservation
              was placed.
            </InfoTip>
          </div>
        </div>

        <div className="grid gap-4 border-t border-[var(--border-rule)] pt-4 sm:grid-cols-2 lg:max-w-[520px]">
          <div className="space-y-1.5">
            <label
              htmlFor="report-from-date"
              className="block text-[13px] font-medium text-[var(--ink-primary)]"
            >
              From date (UTC)
            </label>
            <input
              id="report-from-date"
              type="date"
              value={fromDate}
              onChange={(event) => {
                setActivePreset(null);
                setFromDate(event.target.value);
              }}
              className="tabular-nums h-10 w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="report-to-date"
              className="block text-[13px] font-medium text-[var(--ink-primary)]"
            >
              To date (UTC)
            </label>
            <input
              id="report-to-date"
              type="date"
              value={toDate}
              onChange={(event) => {
                setActivePreset(null);
                setToDate(event.target.value);
              }}
              className="tabular-nums h-10 w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            />
          </div>
        </div>

        {validatedRange.error && (
          <div
            role="alert"
            className="rounded-[4px] border border-[var(--brick-border)] bg-[var(--brick-soft)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--brick)]"
          >
            {validatedRange.error}
          </div>
        )}
      </section>

      {validatedRange.error !== null ? null : isLoading ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-6 text-[14px] text-[var(--ink-muted)]"
        >
          Loading report...
        </div>
      ) : loadError ? (
        <div className="space-y-3">
          <ApiErrorBanner error={loadError} />
          <button
            type="button"
            onClick={() => setReloadTick((tick) => tick + 1)}
            className="inline-flex min-h-[38px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-4 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
          >
            Retry
          </button>
        </div>
      ) : report ? (
        <>
          <section
            aria-label="Report summary"
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <article className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5">
              <p className="text-[13px] font-medium text-[var(--ink-muted)]">
                Total bookings
              </p>
              <p className="tabular-nums mt-2 text-[24px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
                {report.totalBookings}
              </p>
            </article>

            <article className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5">
              <p className="text-[13px] font-medium text-[var(--ink-muted)]">
                Gross bookings
              </p>
              <p className="tabular-nums mt-2 text-[24px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
                {formatVnd(report.grossAmount)}
              </p>
            </article>

            <article className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5">
              <p className="text-[13px] font-medium text-[var(--ink-muted)]">
                Cancellation fees
              </p>
              <p className="tabular-nums mt-2 text-[24px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
                {formatVnd(report.cancellationFees)}
              </p>
            </article>

            <article className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5">
              <div className="flex items-center gap-1">
                <p className="text-[13px] font-medium text-[var(--ink-muted)]">
                  Net revenue
                </p>
                <InfoTip label="Net revenue help" align="right">
                  Confirmed and completed booking totals plus cancellation fees
                  from cancelled bookings.
                </InfoTip>
              </div>
              <p className="tabular-nums mt-2 text-[24px] font-semibold tracking-[-0.02em] text-[var(--accent)]">
                {formatVnd(report.realizedRevenue)}
              </p>
            </article>
          </section>

          {report.totalBookings === 0 ? (
            <div className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-6 text-center sm:p-8">
              <p className="text-[15px] font-medium text-[var(--ink-primary)]">
                No bookings in this date range.
              </p>
              <p className="mt-1 text-[14px] text-[var(--ink-muted)]">
                Try another date range or select All time to view activity.
              </p>
            </div>
          ) : (
            <>
              <section className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)]">
                <div className="border-b border-[var(--border-rule)] px-5 py-4">
                  <h2 className="text-[16px] font-semibold text-[var(--ink-primary)]">
                    Status breakdown
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table
                    aria-label="Status breakdown"
                    className="w-full border-collapse text-left text-[14px]"
                  >
                    <thead>
                      <tr className="border-b border-[var(--border-rule)] bg-[var(--bg-ground)] text-[12px] font-medium text-[var(--ink-muted)]">
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Bookings</th>
                        <th className="px-5 py-3 text-right">Gross</th>
                        <th className="px-5 py-3 text-right">Fees</th>
                        <th className="px-5 py-3 text-right">Net revenue</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.byStatus.map((item) => (
                        <tr
                          key={item.status}
                          className="border-b border-[var(--border-rule)] last:border-b-0"
                        >
                          <td className="px-5 py-3">
                            <StatusBadge status={item.status} />
                          </td>
                          <td className="tabular-nums px-5 py-3 text-right font-medium text-[var(--ink-primary)]">
                            {item.count}
                          </td>
                          <td className="tabular-nums px-5 py-3 text-right text-[var(--ink-primary)]">
                            {formatVnd(item.grossAmount)}
                          </td>
                          <td className="tabular-nums px-5 py-3 text-right text-[var(--ink-muted)]">
                            {formatVnd(item.cancellationFees)}
                          </td>
                          <td className="tabular-nums px-5 py-3 text-right font-semibold text-[var(--ink-primary)]">
                            {formatVnd(item.realizedRevenue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)]">
                <div className="border-b border-[var(--border-rule)] px-5 py-4">
                  <h2 className="text-[16px] font-semibold text-[var(--ink-primary)]">
                    Monthly summary (UTC)
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table
                    aria-label="Monthly summary (UTC)"
                    className="w-full border-collapse text-left text-[14px]"
                  >
                    <thead>
                      <tr className="border-b border-[var(--border-rule)] bg-[var(--bg-ground)] text-[12px] font-medium text-[var(--ink-muted)]">
                        <th className="px-4 py-3">Month</th>
                        <th className="px-4 py-3 text-right">Total</th>
                        <th className="px-4 py-3 text-right">Confirmed</th>
                        <th className="px-4 py-3 text-right">Completed</th>
                        <th className="px-4 py-3 text-right">Pending</th>
                        <th className="px-4 py-3 text-right">Cancelled</th>
                        <th className="px-4 py-3 text-right">Rejected</th>
                        <th className="px-4 py-3 text-right">Gross</th>
                        <th className="px-4 py-3 text-right">Fees</th>
                        <th className="px-4 py-3 text-right">Net revenue</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.byMonth.map((row) => (
                        <tr
                          key={row.month}
                          className="border-b border-[var(--border-rule)] last:border-b-0"
                        >
                          <td className="tabular-nums px-4 py-3 font-medium text-[var(--ink-primary)]">
                            {row.month}
                          </td>
                          <td className="tabular-nums px-4 py-3 text-right font-medium text-[var(--ink-primary)]">
                            {row.totalBookings}
                          </td>
                          <td className="tabular-nums px-4 py-3 text-right text-[var(--ink-primary)]">
                            {row.confirmedCount}
                          </td>
                          <td className="tabular-nums px-4 py-3 text-right text-[var(--ink-primary)]">
                            {row.completedCount}
                          </td>
                          <td className="tabular-nums px-4 py-3 text-right text-[var(--ink-muted)]">
                            {row.pendingCount}
                          </td>
                          <td className="tabular-nums px-4 py-3 text-right text-[var(--ink-muted)]">
                            {row.cancelledCount}
                          </td>
                          <td className="tabular-nums px-4 py-3 text-right text-[var(--ink-muted)]">
                            {row.rejectedCount}
                          </td>
                          <td className="tabular-nums px-4 py-3 text-right text-[var(--ink-primary)]">
                            {formatVnd(row.grossAmount)}
                          </td>
                          <td className="tabular-nums px-4 py-3 text-right text-[var(--ink-muted)]">
                            {formatVnd(row.cancellationFees)}
                          </td>
                          <td className="tabular-nums px-4 py-3 text-right font-semibold text-[var(--ink-primary)]">
                            {formatVnd(row.realizedRevenue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </>
      ) : null}
    </div>
  );
}
