import { RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { extractApiError } from "../../api/errors";
import type { ApiErrorInfo } from "../../api/errors";
import { useAppSelector } from "../../app/hooks";
import { ApiErrorBanner } from "../../components/ApiErrorBanner";
import { InfoTip } from "../../components/InfoTip";
import { PaginationControls } from "../../components/PaginationControls";
import { StatusBadge } from "../../components/StatusBadge";
import {
  formatDateTime,
  formatStatusLabel,
  formatTimeWindow,
  formatVnd,
} from "../../utils/formatters";
import { selectCurrentUser } from "../auth/authSlice";
import { hasPermission } from "../auth/authUtils";
import type { PaginationMeta } from "../catalog/catalogTypes";
import { cancelMyBooking, listMyBookings } from "./bookingApi";
import {
  buildValidatedUtcRange,
  computeCancellationPreview,
} from "./bookingPolicyUtils";
import type { CancellationPreview } from "./bookingPolicyUtils";
import { BOOKING_STATUSES } from "./bookingTypes";
import type { BookingStatus, BookingSummary } from "./bookingTypes";

const PAGE_SIZE_OPTIONS = [10, 20, 50] as const;

interface BookingsFetchState {
  key: string;
  items: BookingSummary[];
  meta: PaginationMeta;
  error: ApiErrorInfo | null;
  fetchedAtMs: number;
}

interface PendingCancellation {
  bookingId: string;
  preview: CancellationPreview;
}

function createEmptyBookingsMeta(limit = 10): PaginationMeta {
  return {
    total: 0,
    page: 1,
    limit,
    totalPages: 1,
  };
}

/** Customer self-service booking history console with UTC date filters and cancellation fee disclosure. */
export function CustomerBookingsPage() {
  const currentUser = useAppSelector(selectCurrentUser);
  const canCancelOwn = hasPermission(
    currentUser?.permissions,
    "booking:cancel_own",
  );

  const [statusFilter, setStatusFilter] = useState<"" | BookingStatus>("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [pageSize, setPageSize] = useState<number>(10);
  const [page, setPage] = useState<number>(1);
  const [reloadTick, setReloadTick] = useState<number>(0);

  const [fetchState, setFetchState] = useState<BookingsFetchState | null>(null);
  const [pendingCancel, setPendingCancel] =
    useState<PendingCancellation | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<ApiErrorInfo | null>(null);

  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const validatedRange = useMemo(
    () => buildValidatedUtcRange(fromDate, toDate),
    [fromDate, toDate],
  );

  const queryKey =
    validatedRange.error === null
      ? JSON.stringify({
          status: statusFilter || null,
          from: validatedRange.from ?? null,
          to: validatedRange.to ?? null,
          page,
          limit: pageSize,
          reloadTick,
        })
      : null;

  useEffect(() => {
    if (!queryKey) {
      return;
    }

    let cancelled = false;

    void listMyBookings({
      status: statusFilter || undefined,
      from: validatedRange.from,
      to: validatedRange.to,
      page,
      limit: pageSize,
    })
      .then((response) => {
        if (cancelled) {
          return;
        }
        setFetchState({
          key: queryKey,
          items: response.data,
          meta: response.meta,
          error: null,
          fetchedAtMs: Date.now(),
        });
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        setFetchState({
          key: queryKey,
          items: [],
          meta: createEmptyBookingsMeta(pageSize),
          error: extractApiError(error),
          fetchedAtMs: Date.now(),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [
    page,
    pageSize,
    queryKey,
    statusFilter,
    validatedRange.from,
    validatedRange.to,
  ]);

  const isLoading = queryKey !== null && fetchState?.key !== queryKey;
  const activeData =
    queryKey !== null && fetchState?.key === queryKey ? fetchState : null;
  const bookings = activeData?.items ?? [];
  const meta = activeData?.meta ?? createEmptyBookingsMeta(pageSize);
  const loadError = activeData?.error ?? null;
  const referenceNowMs = activeData?.fetchedAtMs ?? 0;

  const hasActiveFilters = Boolean(statusFilter || fromDate || toDate);

  const resetFilters = () => {
    setStatusFilter("");
    setFromDate("");
    setToDate("");
    setPageSize(10);
    setPage(1);
    setPendingCancel(null);
    setActionError(null);
    setActionNotice(null);
  };

  const handleOpenCancelConfirm = (booking: BookingSummary) => {
    setActionError(null);
    setActionNotice(null);
    const freshPreview = computeCancellationPreview(booking, Date.now());
    if (!freshPreview.canCancel) {
      setPendingCancel(null);
      setActionNotice("Start time passed. Booking list refreshed.");
      setReloadTick((tick) => tick + 1);
      return;
    }
    setPendingCancel({
      bookingId: booking.id,
      preview: freshPreview,
    });
  };

  const handleConfirmCancel = async (booking: BookingSummary) => {
    const latestPreview = computeCancellationPreview(booking, Date.now());
    if (!latestPreview.canCancel) {
      setPendingCancel(null);
      setActionNotice("Start time passed. Booking list refreshed.");
      setReloadTick((tick) => tick + 1);
      return;
    }

    setCancellingId(booking.id);
    setActionError(null);
    setActionNotice(null);

    try {
      await cancelMyBooking(booking.id);
      if (!isMountedRef.current) {
        return;
      }
      setPendingCancel(null);
      setActionNotice("Booking cancelled.");
      setReloadTick((tick) => tick + 1);
    } catch (error: unknown) {
      if (!isMountedRef.current) {
        return;
      }
      const normalized = extractApiError(error);
      setPendingCancel(null);
      setActionError(normalized);
      if (normalized.statusCode === 400 || normalized.statusCode === 409) {
        setReloadTick((tick) => tick + 1);
      }
    } finally {
      if (isMountedRef.current) {
        setCancellingId(null);
      }
    }
  };

  return (
    <div className="space-y-6 text-left">
      <div className="space-y-1.5">
        <h1 className="text-[26px] leading-[1.2] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
          My bookings
        </h1>
        <p className="max-w-[60ch] text-[15px] text-[var(--ink-muted)]">
          Review reservations or cancel before start time.
        </p>
      </div>

      <section
        aria-label="Booking filters"
        className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-4 sm:p-5"
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
          <div className="space-y-1.5">
            <label
              htmlFor="booking-status-filter"
              className="block text-[13px] font-medium text-[var(--ink-primary)]"
            >
              Status
            </label>
            <select
              id="booking-status-filter"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as "" | BookingStatus);
                setPendingCancel(null);
                setPage(1);
              }}
              className="h-10 w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            >
              <option value="">All statuses</option>
              {BOOKING_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {formatStatusLabel(status)}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-1">
              <label
                htmlFor="booking-from-date"
                className="block text-[13px] font-medium text-[var(--ink-primary)]"
              >
                From date (UTC)
              </label>
              <InfoTip label="Date filter help">
                Date filters match the booking date (UTC) when each reservation
                was placed.
              </InfoTip>
            </div>
            <input
              id="booking-from-date"
              type="date"
              value={fromDate}
              onChange={(event) => {
                setFromDate(event.target.value);
                setPendingCancel(null);
                setPage(1);
              }}
              className="tabular-nums h-10 w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="booking-to-date"
              className="block text-[13px] font-medium text-[var(--ink-primary)]"
            >
              To date (UTC)
            </label>
            <input
              id="booking-to-date"
              type="date"
              value={toDate}
              onChange={(event) => {
                setToDate(event.target.value);
                setPendingCancel(null);
                setPage(1);
              }}
              className="tabular-nums h-10 w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="booking-page-size"
              className="block text-[13px] font-medium text-[var(--ink-primary)]"
            >
              Per page
            </label>
            <select
              id="booking-page-size"
              value={pageSize}
              onChange={(event) => {
                setPageSize(Number(event.target.value));
                setPendingCancel(null);
                setPage(1);
              }}
              className="tabular-nums h-10 w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </div>

          <div>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3.5 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
            >
              <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>Reset filters</span>
            </button>
          </div>
        </div>

        {validatedRange.error && (
          <div
            role="alert"
            className="mt-3 rounded-[4px] border border-[var(--brick-border)] bg-[var(--brick-soft)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--brick)]"
          >
            {validatedRange.error}
          </div>
        )}
      </section>

      {actionNotice && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-[6px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-3 text-[14px] font-medium text-[var(--accent)]"
        >
          {actionNotice}
        </div>
      )}

      {actionError && <ApiErrorBanner error={actionError} />}

      {validatedRange.error !== null ? null : isLoading ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-6 text-[14px] text-[var(--ink-muted)]"
        >
          Loading bookings...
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
      ) : (
        <>
          {bookings.length === 0 ? (
            <div className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-6 text-center sm:p-8">
              <p className="text-[15px] font-medium text-[var(--ink-primary)]">
                {hasActiveFilters
                  ? "No bookings match these filters."
                  : "No bookings yet."}
              </p>
              <p className="mt-1 text-[14px] text-[var(--ink-muted)]">
                {hasActiveFilters
                  ? "Clear active filters to view all bookings."
                  : "Find an open session to reserve your spot."}
              </p>
              <div className="mt-4">
                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex min-h-[38px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-4 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                  >
                    Reset filters
                  </button>
                ) : (
                  <Link
                    to="/"
                    className="inline-flex min-h-[38px] items-center rounded-[4px] bg-[var(--accent)] px-4 text-[14px] font-medium text-white hover:bg-[var(--accent-hover)]"
                  >
                    Browse services
                  </Link>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {bookings.map((booking) => {
                const cancelCheck = computeCancellationPreview(
                  booking,
                  referenceNowMs,
                );
                const isStatusActiveForCancel =
                  booking.status === "PENDING" ||
                  booking.status === "CONFIRMED";
                const isConfirmOpen = pendingCancel?.bookingId === booking.id;
                const isBusy = cancellingId === booking.id;
                const showCancellationFeeLine =
                  booking.status === "CANCELLED" || booking.cancellationFee > 0;

                return (
                  <article
                    key={booking.id}
                    className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/services/${booking.schedule.serviceId}`}
                            className="text-[16px] font-semibold text-[var(--ink-primary)] hover:text-[var(--accent)]"
                          >
                            {booking.schedule.service.name}
                          </Link>
                          {booking.isExclusive && (
                            <span className="inline-flex items-center rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--accent)]">
                              Private
                            </span>
                          )}
                        </div>
                        <p className="text-[14px] text-[var(--ink-muted)]">
                          {booking.schedule.service.provider.name}
                        </p>
                        <p className="text-[13px] text-[var(--ink-muted)]">
                          {booking.schedule.serviceUnit.name}
                        </p>
                      </div>

                      <StatusBadge status={booking.status} />
                    </div>

                    <dl className="mt-4 grid gap-3 border-t border-[var(--border-rule)] pt-4 text-[14px] sm:grid-cols-3">
                      <div>
                        <dt className="text-[12px] font-medium text-[var(--ink-muted)]">
                          Session time
                        </dt>
                        <dd className="tabular-nums mt-0.5 font-medium text-[var(--ink-primary)]">
                          {formatTimeWindow(
                            booking.schedule.startTime,
                            booking.schedule.endTime,
                          )}
                        </dd>
                      </div>

                      <div>
                        <dt className="text-[12px] font-medium text-[var(--ink-muted)]">
                          Reserved
                        </dt>
                        <dd className="tabular-nums mt-0.5 font-medium text-[var(--ink-primary)]">
                          {booking.reservedSeats}{" "}
                          {booking.reservedSeats === 1 ? "seat" : "seats"}
                        </dd>
                      </div>

                      <div>
                        <dt className="text-[12px] font-medium text-[var(--ink-muted)]">
                          Total
                        </dt>
                        <dd className="tabular-nums mt-0.5 font-semibold text-[var(--ink-primary)]">
                          {formatVnd(booking.totalPrice)}
                        </dd>
                      </div>
                    </dl>

                    {showCancellationFeeLine && (
                      <p className="tabular-nums mt-3 text-[13px] font-medium text-[var(--ink-muted)]">
                        Cancellation fee: {formatVnd(booking.cancellationFee)}
                      </p>
                    )}

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-rule)] pt-3.5">
                      <details className="text-[13px] text-[var(--ink-muted)]">
                        <summary className="cursor-pointer select-none font-medium text-[var(--ink-primary)] hover:text-[var(--accent)]">
                          More details
                        </summary>
                        <dl className="mt-2.5 grid gap-2 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] p-3 text-[13px] sm:grid-cols-3">
                          <div className="min-w-0">
                            <dt className="text-[12px] text-[var(--ink-muted)]">
                              Booking ID
                            </dt>
                            <dd className="tabular-nums truncate font-medium text-[var(--ink-primary)]">
                              {booking.id}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[12px] text-[var(--ink-muted)]">
                              Unit price
                            </dt>
                            <dd className="tabular-nums font-medium text-[var(--ink-primary)]">
                              {formatVnd(booking.unitPrice)}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-[12px] text-[var(--ink-muted)]">
                              Booked on
                            </dt>
                            <dd className="tabular-nums font-medium text-[var(--ink-primary)]">
                              {formatDateTime(booking.bookedAt)}
                            </dd>
                          </div>
                          {booking.cancelledAt && (
                            <div>
                              <dt className="text-[12px] text-[var(--ink-muted)]">
                                Cancelled on
                              </dt>
                              <dd className="tabular-nums font-medium text-[var(--ink-primary)]">
                                {formatDateTime(booking.cancelledAt)}
                              </dd>
                            </div>
                          )}
                        </dl>
                      </details>

                      {canCancelOwn && isStatusActiveForCancel && (
                        <div className="flex items-center gap-1.5">
                          {cancelCheck.canCancel ? (
                            !isConfirmOpen && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleOpenCancelConfirm(booking)}
                                className="inline-flex min-h-[36px] items-center rounded-[4px] border border-[var(--brick-border)] bg-[var(--bg-surface)] px-3 text-[13px] font-medium text-[var(--brick)] hover:bg-[var(--brick-soft)] disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                Cancel booking
                              </button>
                            )
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled
                                className="inline-flex min-h-[36px] cursor-not-allowed items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] px-3 text-[13px] font-medium text-[var(--ink-muted)] opacity-70"
                              >
                                Cancellation unavailable
                              </button>
                              <InfoTip
                                label="Cancellation policy note"
                                align="right"
                              >
                                Bookings cannot be cancelled once the start time
                                has passed.
                              </InfoTip>
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    {canCancelOwn && isConfirmOpen && pendingCancel && (
                      <div className="mt-3 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] p-3.5">
                        <p className="tabular-nums text-[13px] text-[var(--ink-primary)]">
                          {pendingCancel.preview.isLateFee
                            ? `Cancel this booking? A 50% cancellation fee (${formatVnd(pendingCancel.preview.fee)}) applies. Refund: ${formatVnd(pendingCancel.preview.refundAmount)}.`
                            : `Cancel this booking? No fee applies (${formatVnd(0)}). Refund: ${formatVnd(pendingCancel.preview.refundAmount)}.`}
                        </p>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleConfirmCancel(booking)}
                            className="inline-flex min-h-[36px] items-center rounded-[4px] bg-[var(--brick)] px-3.5 text-[13px] font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {isBusy ? "Cancelling..." : "Confirm cancel"}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setPendingCancel(null)}
                            className="inline-flex min-h-[36px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3.5 text-[13px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            Keep booking
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {validatedRange.error === null && (
            <PaginationControls
              page={page}
              totalPages={Math.max(1, meta.totalPages)}
              totalItems={meta.total}
              itemLabel="bookings"
              singularItemLabel="booking"
              onPageChange={(nextPage) => {
                setPendingCancel(null);
                setPage(nextPage);
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
