import {
  ArrowLeft,
  Clock,
  MapPin,
  Minus,
  Phone,
  Plus,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { extractApiError } from "../../api/errors";
import type { ApiErrorInfo } from "../../api/errors";
import { useAppSelector } from "../../app/hooks";
import { ApiErrorBanner } from "../../components/ApiErrorBanner";
import { InfoTip } from "../../components/InfoTip";
import { StatusBadge } from "../../components/StatusBadge";
import { selectSessionStatus } from "../../features/auth/authSlice";
import { formatTimeWindow, formatVnd } from "../../utils/formatters";
import { getPublicServiceById } from "./catalogApi";
import type { ServiceDetail, ServiceUpcomingSchedule } from "./catalogTypes";
import {
  calculateBookingPreview,
  canBuyoutSchedule,
  clampBookingQuantity,
  getScheduleBlockReason,
  isScheduleBookable,
  isServiceAvailable,
  isWithinCancellationFeeWindow,
  sortSchedulesByStartTime,
} from "./serviceBookingUtils";

function computeOccupancyPercent(slot: ServiceUpcomingSchedule): number {
  if (slot.capacity <= 0) {
    return 100;
  }
  const ratio = (slot.bookedCount / slot.capacity) * 100;
  return Math.min(100, Math.max(0, Math.round(ratio)));
}

interface ServiceLoadState {
  key: string;
  service: ServiceDetail | null;
  error: ApiErrorInfo | null;
  isNotFound: boolean;
}

export function ServiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const sessionStatus = useAppSelector(selectSessionStatus);

  const [loadState, setLoadState] = useState<ServiceLoadState | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState<number>(1);
  const [buyoutSelected, setBuyoutSelected] = useState<boolean>(false);

  const requestKey = id ? `${id}::${reloadTick}` : null;

  useEffect(() => {
    if (!id || !requestKey) {
      return;
    }

    let cancelled = false;

    void getPublicServiceById(id)
      .then((detail) => {
        if (cancelled) {
          return;
        }
        const nowMs = Date.now();
        const serviceBookable = isServiceAvailable(detail);
        const sorted = sortSchedulesByStartTime(detail.upcomingSchedules);
        const firstBookable = serviceBookable
          ? (sorted.find((slot) =>
              isScheduleBookable(slot, detail.bookingMode, nowMs, true),
            ) ?? null)
          : null;

        setLoadState({
          key: requestKey,
          service: detail,
          error: null,
          isNotFound: false,
        });
        setSelectedSlotId(firstBookable?.id ?? null);
        setQuantity(1);
        setBuyoutSelected(false);
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        const normalized = extractApiError(error);
        const notFound =
          normalized.statusCode === 404 ||
          normalized.code === "SERVICE_NOT_FOUND";
        setLoadState({
          key: requestKey,
          service: null,
          error: notFound ? null : normalized,
          isNotFound: notFound,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [id, requestKey]);

  const isLoading = requestKey !== null && loadState?.key !== requestKey;
  const activeLoadState =
    requestKey !== null && loadState?.key === requestKey ? loadState : null;
  const isNotFound = !id || Boolean(activeLoadState?.isNotFound);
  const apiError = activeLoadState?.error ?? null;
  const service = activeLoadState?.service ?? null;
  const isServiceBookable = service ? isServiceAvailable(service) : false;

  const sortedSchedules = useMemo(
    () => (service ? sortSchedulesByStartTime(service.upcomingSchedules) : []),
    [service],
  );

  const selectedSlot = useMemo(
    () =>
      isServiceBookable
        ? (sortedSchedules.find((slot) => slot.id === selectedSlotId) ?? null)
        : null,
    [isServiceBookable, selectedSlotId, sortedSchedules],
  );

  const previewSummary = useMemo(() => {
    if (!service || !selectedSlot || !isServiceBookable) {
      return null;
    }
    return calculateBookingPreview({
      unitPrice: service.price,
      bookingMode: service.bookingMode,
      slot: selectedSlot,
      quantity,
      buyoutSelected,
      isServiceBookable,
    });
  }, [buyoutSelected, isServiceBookable, quantity, selectedSlot, service]);

  const handleSelectSlot = (slot: ServiceUpcomingSchedule) => {
    if (
      !service ||
      !isServiceBookable ||
      !isScheduleBookable(slot, service.bookingMode, undefined, true)
    ) {
      return;
    }
    setSelectedSlotId(slot.id);
    const slotCanBuyout = canBuyoutSchedule(
      slot,
      service.bookingMode,
      undefined,
      isServiceBookable,
    );
    if (!slotCanBuyout) {
      setBuyoutSelected(false);
    }
    const nextSummary = calculateBookingPreview({
      unitPrice: service.price,
      bookingMode: service.bookingMode,
      slot,
      quantity,
      buyoutSelected: buyoutSelected && slotCanBuyout,
      isServiceBookable,
    });
    setQuantity(nextSummary.quantity);
  };

  if (isLoading) {
    return (
      <div className="space-y-4 text-left">
        <Link
          to="/#catalog-explorer"
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
        >
          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>Back to services</span>
        </Link>
        <div
          role="status"
          aria-live="polite"
          className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-6 text-[14px] text-[var(--ink-muted)]"
        >
          Loading service details...
        </div>
      </div>
    );
  }

  if (isNotFound) {
    return (
      <div className="space-y-4 text-left">
        <div className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-6 sm:p-8">
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
            Service not found
          </h1>
          <p className="mt-2 max-w-[60ch] text-[14px] text-[var(--ink-muted)]">
            This service is unavailable or may have been removed.
          </p>
          <Link
            to="/#catalog-explorer"
            className="mt-5 inline-flex min-h-[38px] items-center gap-1.5 rounded-[4px] bg-[var(--accent)] px-4 text-[14px] font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>Back to services</span>
          </Link>
        </div>
      </div>
    );
  }

  if (apiError || !service) {
    return (
      <div className="space-y-4 text-left">
        <Link
          to="/#catalog-explorer"
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
        >
          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>Back to services</span>
        </Link>
        {apiError && <ApiErrorBanner error={apiError} />}
        <button
          type="button"
          onClick={() => setReloadTick((prev) => prev + 1)}
          className="inline-flex min-h-[38px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-4 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-left">
      <div>
        <Link
          to="/#catalog-explorer"
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
        >
          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>Back to services</span>
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <div className="space-y-6">
          <section className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-[var(--ink-muted)]">
                {service.category.name}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={service.bookingMode} />
                {!isServiceBookable && <StatusBadge status="INACTIVE" />}
              </div>
            </div>

            {!isServiceBookable && (
              <p className="mt-3 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--ink-muted)]">
                Service currently unavailable.
              </p>
            )}

            <h1 className="mt-3 text-[26px] leading-[1.2] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
              {service.name}
            </h1>

            {service.description && (
              <p className="mt-2.5 max-w-[60ch] text-[15px] leading-[1.5] text-[var(--ink-muted)]">
                {service.description}
              </p>
            )}

            <dl className="mt-5 grid gap-4 border-t border-[var(--border-rule)] pt-4 sm:grid-cols-3">
              <div>
                <dt className="text-[12px] font-medium text-[var(--ink-muted)]">
                  Price
                </dt>
                <dd className="tabular-nums mt-0.5 text-[18px] font-semibold text-[var(--ink-primary)]">
                  {formatVnd(service.price)}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] font-medium text-[var(--ink-muted)]">
                  Duration
                </dt>
                <dd className="tabular-nums mt-0.5 flex items-center gap-1.5 text-[15px] font-medium text-[var(--ink-primary)]">
                  <Clock size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span>{service.durationMinutes} min</span>
                </dd>
              </div>
              <div>
                <dt className="text-[12px] font-medium text-[var(--ink-muted)]">
                  Capacity
                </dt>
                <dd className="tabular-nums mt-0.5 flex items-center gap-1.5 text-[15px] font-medium text-[var(--ink-primary)]">
                  <Users size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span>
                    {service.capacity}{" "}
                    {service.capacity === 1 ? "seat" : "seats"}
                  </span>
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5">
            <h2 className="text-[16px] font-semibold text-[var(--ink-primary)]">
              Venue
            </h2>
            <div className="mt-3 space-y-1.5 text-[14px]">
              <p className="font-medium text-[var(--ink-primary)]">
                {service.provider.name}
              </p>
              {service.provider.address && (
                <p className="flex items-start gap-2 text-[var(--ink-muted)]">
                  <MapPin
                    size={16}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="mt-0.5 shrink-0"
                  />
                  <span>{service.provider.address}</span>
                </p>
              )}
              {service.provider.phone && (
                <p className="flex items-center gap-2 text-[var(--ink-muted)]">
                  <Phone
                    size={16}
                    strokeWidth={1.75}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                  <span className="tabular-nums">{service.provider.phone}</span>
                </p>
              )}
            </div>
          </section>

          <section className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
                  Available times
                </h2>
                <InfoTip label="Booking mode details">
                  Shared books individual seats. Private reserves every seat in
                  the slot.
                </InfoTip>
              </div>
              <span className="tabular-nums text-[13px] text-[var(--ink-muted)]">
                {sortedSchedules.length}{" "}
                {sortedSchedules.length === 1 ? "slot" : "slots"}
              </span>
            </div>

            <details className="mt-3 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] px-3.5 py-2.5">
              <summary className="cursor-pointer select-none text-[13px] font-medium text-[var(--ink-primary)] hover:text-[var(--accent)]">
                Booking & cancellation policy
              </summary>
              <ul className="mt-2.5 space-y-1 border-t border-[var(--border-rule)] pt-2.5 text-[13px] text-[var(--ink-muted)]">
                <li>
                  Shared bookings price per seat; exclusive bookings reserve the
                  whole slot.
                </li>
                <li>
                  Pending or early cancellations (24+ hours ahead) carry a 0%
                  fee.
                </li>
                <li>
                  Confirmed cancellations within 24 hours of start time carry a
                  50% fee.
                </li>
              </ul>
            </details>

            {sortedSchedules.length === 0 ? (
              <p className="mt-4 text-[14px] text-[var(--ink-muted)]">
                No upcoming times available.
              </p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {sortedSchedules.map((slot) => {
                  const blockReason = getScheduleBlockReason(
                    slot,
                    service.bookingMode,
                    undefined,
                    isServiceBookable,
                  );
                  const bookable = blockReason === null;
                  const isSelected = bookable && slot.id === selectedSlotId;
                  const occupancyPercent = computeOccupancyPercent(slot);
                  const showLateFeeHint =
                    bookable && isWithinCancellationFeeWindow(slot.startTime);

                  return (
                    <button
                      key={slot.id}
                      type="button"
                      disabled={!bookable}
                      aria-pressed={isSelected}
                      onClick={() => handleSelectSlot(slot)}
                      className={`w-full rounded-[6px] border p-4 text-left transition-colors ${
                        isSelected
                          ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                          : "border-[var(--border-rule)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                      } disabled:cursor-not-allowed disabled:bg-[var(--bg-ground)] disabled:opacity-65`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="tabular-nums text-[14px] font-semibold text-[var(--ink-primary)]">
                          {formatTimeWindow(slot.startTime, slot.endTime)}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="tabular-nums text-[13px] font-medium text-[var(--ink-muted)]">
                            {slot.remainingSeats} / {slot.capacity} left
                          </span>
                          <StatusBadge status={slot.availability} />
                        </div>
                      </div>

                      <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                        <div
                          className={`h-full rounded-full ${
                            slot.availability === "FULL"
                              ? "bg-[var(--ink-muted)]"
                              : "bg-[var(--accent)]"
                          }`}
                          style={{ width: `${occupancyPercent}%` }}
                        />
                      </div>

                      {(showLateFeeHint || blockReason) && (
                        <p
                          className={`mt-2 text-[12px] ${
                            showLateFeeHint
                              ? "text-[var(--ochre)]"
                              : "text-[var(--ink-muted)]"
                          }`}
                        >
                          {blockReason ?? "Within 24h: 50% late cancel fee"}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <aside className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5 sm:p-6 lg:sticky lg:top-24">
          <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
            Booking summary
          </h2>

          {!isServiceBookable ? (
            <div className="mt-4">
              <p className="rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] px-3.5 py-2.5 text-[14px] text-[var(--ink-muted)]">
                Service currently unavailable.
              </p>
            </div>
          ) : !selectedSlot || !previewSummary ? (
            <div className="mt-4 space-y-4">
              <p className="text-[14px] text-[var(--ink-muted)]">
                Select an available time to review seats and pricing.
              </p>

              {sessionStatus !== "authenticated" ? (
                <Link
                  to="/login"
                  state={{ from: location }}
                  className="inline-flex min-h-[40px] w-full items-center justify-center rounded-[4px] bg-[var(--accent)] px-4 text-[14px] font-medium text-white hover:bg-[var(--accent-hover)]"
                >
                  Sign in to book
                </Link>
              ) : (
                <p className="rounded-[4px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--accent)]">
                  Online booking opens soon
                </p>
              )}
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {service.bookingMode === "BOTH" && (
                <div className="space-y-1.5 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] p-3">
                  <label className="flex cursor-pointer items-center gap-2 text-[14px] font-medium text-[var(--ink-primary)]">
                    <input
                      id="buyout-toggle"
                      type="checkbox"
                      disabled={!previewSummary.canBuyout}
                      checked={buyoutSelected && previewSummary.canBuyout}
                      onChange={(event) => {
                        const checked = event.target.checked;
                        setBuyoutSelected(checked);
                        const nextSummary = calculateBookingPreview({
                          unitPrice: service.price,
                          bookingMode: service.bookingMode,
                          slot: selectedSlot,
                          quantity,
                          buyoutSelected: checked,
                        });
                        setQuantity(nextSummary.quantity);
                      }}
                      className="h-4 w-4 accent-[var(--accent)]"
                    />
                    <span>Book entire slot</span>
                  </label>
                  {!previewSummary.canBuyout && (
                    <p className="text-[12px] text-[var(--ink-muted)]">
                      Unavailable once seats are reserved.
                    </p>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="booking-quantity"
                  className="block text-[13px] font-medium text-[var(--ink-primary)]"
                >
                  {previewSummary.isExclusive ? "Party size" : "Seats"}
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    disabled={previewSummary.quantity <= 1}
                    onClick={() =>
                      setQuantity((prev) =>
                        clampBookingQuantity(
                          prev - 1,
                          previewSummary.maxQuantity,
                        ),
                      )
                    }
                    className="inline-flex h-9 w-9 items-center justify-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Minus size={16} strokeWidth={1.75} aria-hidden="true" />
                  </button>

                  <input
                    id="booking-quantity"
                    type="number"
                    min={1}
                    max={previewSummary.maxQuantity}
                    value={previewSummary.quantity}
                    onChange={(event) => {
                      const parsed = Number(event.target.value);
                      setQuantity(
                        clampBookingQuantity(
                          Number.isFinite(parsed) ? parsed : 1,
                          previewSummary.maxQuantity,
                        ),
                      );
                    }}
                    className="tabular-nums h-9 w-20 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-2.5 text-center text-[14px] text-[var(--ink-primary)]"
                  />

                  <button
                    type="button"
                    aria-label="Increase quantity"
                    disabled={
                      previewSummary.quantity >= previewSummary.maxQuantity
                    }
                    onClick={() =>
                      setQuantity((prev) =>
                        clampBookingQuantity(
                          prev + 1,
                          previewSummary.maxQuantity,
                        ),
                      )
                    }
                    className="inline-flex h-9 w-9 items-center justify-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
                  </button>

                  <span className="tabular-nums text-[12px] text-[var(--ink-muted)]">
                    Max {previewSummary.maxQuantity}
                  </span>
                </div>
              </div>

              <dl className="space-y-2.5 border-t border-[var(--border-rule)] pt-4 text-[14px]">
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-[var(--ink-muted)]">Selected time</dt>
                  <dd className="tabular-nums text-right font-medium text-[var(--ink-primary)]">
                    {formatTimeWindow(
                      selectedSlot.startTime,
                      selectedSlot.endTime,
                    )}
                  </dd>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--ink-muted)]">Seats reserved</dt>
                  <dd className="tabular-nums font-medium text-[var(--ink-primary)]">
                    {previewSummary.isExclusive
                      ? `${previewSummary.reservedSeats} (entire slot)`
                      : previewSummary.reservedSeats}
                  </dd>
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-[var(--border-rule)] pt-3">
                  <dt className="font-semibold text-[var(--ink-primary)]">
                    Total
                  </dt>
                  <dd className="tabular-nums text-[19px] font-semibold text-[var(--ink-primary)]">
                    {formatVnd(previewSummary.totalPrice)}
                  </dd>
                </div>
              </dl>

              {sessionStatus !== "authenticated" ? (
                <Link
                  to="/login"
                  state={{ from: location }}
                  className="inline-flex min-h-[40px] w-full items-center justify-center rounded-[4px] bg-[var(--accent)] px-4 text-[14px] font-medium text-white hover:bg-[var(--accent-hover)]"
                >
                  Sign in to book
                </Link>
              ) : (
                <p className="rounded-[4px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--accent)]">
                  Online booking opens soon
                </p>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
