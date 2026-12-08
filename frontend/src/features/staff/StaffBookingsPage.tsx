import { RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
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
import {
  cancelManagedBooking,
  completeBooking,
  confirmBooking,
  listManageBookings,
  rejectBooking,
} from "../bookings/bookingApi";
import {
  buildValidatedUtcRange,
  canComplete,
  canConfirmOrReject,
  canStaffCancel,
} from "../bookings/bookingPolicyUtils";
import { BOOKING_STATUSES } from "../bookings/bookingTypes";
import type { BookingStatus, BookingSummary } from "../bookings/bookingTypes";
import {
  listManageProviders,
  listManageServices,
  listPublicProviders,
  listPublicServices,
} from "../catalog/catalogApi";
import type {
  PaginationMeta,
  Provider,
  ServiceSummary,
} from "../catalog/catalogTypes";

const PAGE_SIZE_OPTIONS = [10, 20, 50] as const;

interface QueueFetchState {
  key: string;
  items: BookingSummary[];
  meta: PaginationMeta;
  error: ApiErrorInfo | null;
}

interface PendingActionState {
  bookingId: string;
  kind: "reject" | "cancel";
}

function createEmptyQueueMeta(limit = 10): PaginationMeta {
  return {
    total: 0,
    page: 1,
    limit,
    totalPages: 1,
  };
}

/** Staff and admin operational booking queue with permission-scoped filters and lifecycle actions. */
export function StaffBookingsPage() {
  const currentUser = useAppSelector(selectCurrentUser);
  const permissions = currentUser?.permissions;

  const canManageServices = hasPermission(permissions, "service:manage");
  const canManageProviders = hasPermission(permissions, "provider:manage");
  const canProcessBookings = hasPermission(permissions, "booking:process");

  const [services, setServices] = useState<ServiceSummary[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);

  const [statusFilter, setStatusFilter] = useState<"" | BookingStatus>("");
  const [serviceFilter, setServiceFilter] = useState("");
  const [providerFilter, setProviderFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [pageSize, setPageSize] = useState<number>(10);
  const [page, setPage] = useState<number>(1);
  const [reloadTick, setReloadTick] = useState<number>(0);

  const [fetchState, setFetchState] = useState<QueueFetchState | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingActionState | null>(
    null,
  );
  const [busyBookingId, setBusyBookingId] = useState<string | null>(null);
  const [busyActionKind, setBusyActionKind] = useState<
    "confirm" | "reject" | "complete" | "cancel" | null
  >(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<ApiErrorInfo | null>(null);

  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    const servicesPromise = canManageServices
      ? listManageServices({ limit: 50 })
      : listPublicServices({ limit: 50 });
    const providersPromise = canManageProviders
      ? listManageProviders({ limit: 50 })
      : listPublicProviders({ limit: 50 });

    void Promise.allSettled([servicesPromise, providersPromise]).then(
      ([servicesRes, providersRes]) => {
        if (cancelled) {
          return;
        }
        if (servicesRes.status === "fulfilled") {
          setServices(servicesRes.value.data);
        }
        if (providersRes.status === "fulfilled") {
          setProviders(providersRes.value.data);
        }
      },
    );

    return () => {
      cancelled = true;
    };
  }, [canManageProviders, canManageServices]);

  const validatedRange = useMemo(
    () => buildValidatedUtcRange(fromDate, toDate),
    [fromDate, toDate],
  );

  const queryKey =
    validatedRange.error === null
      ? JSON.stringify({
          status: statusFilter || null,
          serviceId: serviceFilter || null,
          providerId: providerFilter || null,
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

    void listManageBookings({
      status: statusFilter || undefined,
      serviceId: serviceFilter || undefined,
      providerId: providerFilter || undefined,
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
        });
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        setFetchState({
          key: queryKey,
          items: [],
          meta: createEmptyQueueMeta(pageSize),
          error: extractApiError(error),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [
    page,
    pageSize,
    providerFilter,
    queryKey,
    serviceFilter,
    statusFilter,
    validatedRange.from,
    validatedRange.to,
  ]);

  const isLoading = queryKey !== null && fetchState?.key !== queryKey;
  const activeData =
    queryKey !== null && fetchState?.key === queryKey ? fetchState : null;
  const bookings = activeData?.items ?? [];
  const meta = activeData?.meta ?? createEmptyQueueMeta(pageSize);
  const loadError = activeData?.error ?? null;

  const hasActiveFilters = Boolean(
    statusFilter || serviceFilter || providerFilter || fromDate || toDate,
  );

  const resetFilters = () => {
    setStatusFilter("");
    setServiceFilter("");
    setProviderFilter("");
    setFromDate("");
    setToDate("");
    setPageSize(10);
    setPage(1);
    setPendingAction(null);
    setActionError(null);
    setActionNotice(null);
  };

  const runTransition = async (
    bookingId: string,
    kind: "confirm" | "reject" | "complete" | "cancel",
  ) => {
    if (busyBookingId !== null) {
      return;
    }

    setBusyBookingId(bookingId);
    setBusyActionKind(kind);
    setActionError(null);
    setActionNotice(null);

    try {
      if (kind === "confirm") {
        await confirmBooking(bookingId);
      } else if (kind === "reject") {
        await rejectBooking(bookingId);
      } else if (kind === "complete") {
        await completeBooking(bookingId);
      } else {
        await cancelManagedBooking(bookingId);
      }

      if (!isMountedRef.current) {
        return;
      }

      const noticeByKind: Record<typeof kind, string> = {
        confirm: "Booking confirmed.",
        reject: "Booking rejected.",
        complete: "Booking completed.",
        cancel: "Booking cancelled.",
      };
      setPendingAction(null);
      setActionNotice(noticeByKind[kind]);
      setReloadTick((tick) => tick + 1);
    } catch (error: unknown) {
      if (!isMountedRef.current) {
        return;
      }
      const normalized = extractApiError(error);
      setPendingAction(null);
      setActionError(normalized);
      if (
        normalized.statusCode === 400 ||
        normalized.statusCode === 404 ||
        normalized.statusCode === 409
      ) {
        setReloadTick((tick) => tick + 1);
      }
    } finally {
      if (isMountedRef.current) {
        setBusyBookingId(null);
        setBusyActionKind(null);
      }
    }
  };

  const isTransitionInFlight = busyBookingId !== null;

  return (
    <div className="space-y-6 text-left">
      <div className="space-y-1.5">
        <h1 className="text-[26px] leading-[1.2] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
          Bookings
        </h1>
        <p className="max-w-[60ch] text-[15px] text-[var(--ink-muted)]">
          Review customer reservations and process booking statuses.
        </p>
      </div>

      <section
        aria-label="Booking queue filters"
        className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-4 sm:p-5"
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
          <div className="space-y-1.5">
            <label
              htmlFor="staff-booking-status"
              className="block text-[13px] font-medium text-[var(--ink-primary)]"
            >
              Status
            </label>
            <select
              id="staff-booking-status"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as "" | BookingStatus);
                setPendingAction(null);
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
            <label
              htmlFor="staff-booking-service"
              className="block text-[13px] font-medium text-[var(--ink-primary)]"
            >
              Service
            </label>
            <select
              id="staff-booking-service"
              value={serviceFilter}
              onChange={(event) => {
                setServiceFilter(event.target.value);
                setPendingAction(null);
                setPage(1);
              }}
              className="h-10 w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            >
              <option value="">All services</option>
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="staff-booking-provider"
              className="block text-[13px] font-medium text-[var(--ink-primary)]"
            >
              Provider
            </label>
            <select
              id="staff-booking-provider"
              value={providerFilter}
              onChange={(event) => {
                setProviderFilter(event.target.value);
                setPendingAction(null);
                setPage(1);
              }}
              className="h-10 w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            >
              <option value="">All providers</option>
              {providers.map((provider) => (
                <option key={provider.id} value={provider.id}>
                  {provider.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="staff-booking-page-size"
              className="block text-[13px] font-medium text-[var(--ink-primary)]"
            >
              Per page
            </label>
            <select
              id="staff-booking-page-size"
              value={pageSize}
              onChange={(event) => {
                setPageSize(Number(event.target.value));
                setPendingAction(null);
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

          <div className="space-y-1.5">
            <div className="flex items-center gap-1">
              <label
                htmlFor="staff-booking-from"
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
              id="staff-booking-from"
              type="date"
              value={fromDate}
              onChange={(event) => {
                setFromDate(event.target.value);
                setPendingAction(null);
                setPage(1);
              }}
              className="tabular-nums h-10 w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="staff-booking-to"
              className="block text-[13px] font-medium text-[var(--ink-primary)]"
            >
              To date (UTC)
            </label>
            <input
              id="staff-booking-to"
              type="date"
              value={toDate}
              onChange={(event) => {
                setToDate(event.target.value);
                setPendingAction(null);
                setPage(1);
              }}
              className="tabular-nums h-10 w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-2">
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
                  : "No bookings in the queue."}
              </p>
              <p className="mt-1 text-[14px] text-[var(--ink-muted)]">
                {hasActiveFilters
                  ? "Clear active filters to view all bookings."
                  : "New customer reservations will appear here."}
              </p>
              {hasActiveFilters && (
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex min-h-[38px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-4 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                  >
                    Reset filters
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {bookings.map((booking) => {
                const showCancellationFeeLine =
                  booking.status === "CANCELLED" || booking.cancellationFee > 0;
                const isRowBusy = busyBookingId === booking.id;
                const isPendingReject =
                  pendingAction?.bookingId === booking.id &&
                  pendingAction.kind === "reject";
                const isPendingCancel =
                  pendingAction?.bookingId === booking.id &&
                  pendingAction.kind === "cancel";

                return (
                  <article
                    key={booking.id}
                    className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-[16px] font-semibold text-[var(--ink-primary)]">
                            {booking.customer.fullName}
                          </h2>
                          {booking.isExclusive && (
                            <span className="inline-flex items-center rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-0.5 text-[12px] font-medium text-[var(--accent)]">
                              Private
                            </span>
                          )}
                        </div>
                        <p className="break-all text-[13px] text-[var(--ink-muted)]">
                          {booking.customer.email}
                        </p>
                      </div>

                      <StatusBadge status={booking.status} />
                    </div>

                    <dl className="mt-4 grid gap-3 border-t border-[var(--border-rule)] pt-4 text-[14px] sm:grid-cols-2 lg:grid-cols-4">
                      <div>
                        <dt className="text-[12px] font-medium text-[var(--ink-muted)]">
                          Service and venue
                        </dt>
                        <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                          {booking.schedule.service.name}
                        </dd>
                        <dd className="text-[13px] text-[var(--ink-muted)]">
                          {booking.schedule.serviceUnit.name}
                        </dd>
                        <dd className="text-[13px] text-[var(--ink-muted)]">
                          {booking.schedule.service.provider.name}
                        </dd>
                      </div>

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

                      {canProcessBookings && (
                        <div className="flex flex-wrap items-center gap-2">
                          {canConfirmOrReject(booking.status) &&
                            !isPendingReject && (
                              <>
                                <button
                                  type="button"
                                  disabled={isTransitionInFlight}
                                  onClick={() =>
                                    void runTransition(booking.id, "confirm")
                                  }
                                  className="inline-flex min-h-[36px] items-center rounded-[4px] bg-[var(--accent)] px-3.5 text-[13px] font-medium text-white hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {isRowBusy && busyActionKind === "confirm"
                                    ? "Confirming..."
                                    : "Confirm"}
                                </button>
                                <button
                                  type="button"
                                  disabled={isTransitionInFlight}
                                  onClick={() => {
                                    setActionError(null);
                                    setActionNotice(null);
                                    setPendingAction({
                                      bookingId: booking.id,
                                      kind: "reject",
                                    });
                                  }}
                                  className="inline-flex min-h-[36px] items-center rounded-[4px] border border-[var(--brick-border)] bg-[var(--bg-surface)] px-3 text-[13px] font-medium text-[var(--brick)] hover:bg-[var(--brick-soft)] disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  Reject
                                </button>
                              </>
                            )}

                          {canComplete(booking.status) && !isPendingCancel && (
                            <button
                              type="button"
                              disabled={isTransitionInFlight}
                              onClick={() =>
                                void runTransition(booking.id, "complete")
                              }
                              className="inline-flex min-h-[36px] items-center rounded-[4px] bg-[var(--accent)] px-3.5 text-[13px] font-medium text-white hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {isRowBusy && busyActionKind === "complete"
                                ? "Completing..."
                                : "Complete"}
                            </button>
                          )}

                          {booking.status === "CONFIRMED" &&
                            canStaffCancel(booking.status) &&
                            !isPendingCancel && (
                              <button
                                type="button"
                                disabled={isTransitionInFlight}
                                onClick={() => {
                                  setActionError(null);
                                  setActionNotice(null);
                                  setPendingAction({
                                    bookingId: booking.id,
                                    kind: "cancel",
                                  });
                                }}
                                className="inline-flex min-h-[36px] items-center rounded-[4px] border border-[var(--brick-border)] bg-[var(--bg-surface)] px-3 text-[13px] font-medium text-[var(--brick)] hover:bg-[var(--brick-soft)] disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                Cancel
                              </button>
                            )}
                        </div>
                      )}
                    </div>

                    {canProcessBookings &&
                      (isPendingReject || isPendingCancel) && (
                        <div className="mt-3 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] p-3.5">
                          <p className="tabular-nums text-[13px] text-[var(--ink-primary)]">
                            {isPendingReject
                              ? "Reject this booking and release reserved seats?"
                              : `Cancel this booking? No fee applies (${formatVnd(0)}) and seats will be released.`}
                          </p>
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={isTransitionInFlight}
                              onClick={() =>
                                void runTransition(
                                  booking.id,
                                  isPendingReject ? "reject" : "cancel",
                                )
                              }
                              className="inline-flex min-h-[36px] items-center rounded-[4px] bg-[var(--brick)] px-3.5 text-[13px] font-medium text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {isRowBusy
                                ? isPendingReject
                                  ? "Rejecting..."
                                  : "Cancelling..."
                                : isPendingReject
                                  ? "Confirm reject"
                                  : "Confirm cancel"}
                            </button>
                            <button
                              type="button"
                              disabled={isTransitionInFlight}
                              onClick={() => setPendingAction(null)}
                              className="inline-flex min-h-[36px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3.5 text-[13px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              Back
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
                setPendingAction(null);
                setPage(nextPage);
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
