import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  MapPin,
  Minus,
  Phone,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { extractApiError } from "../../api/errors";
import type { ApiErrorInfo } from "../../api/errors";
import { useAppSelector } from "../../app/hooks";
import { ApiErrorBanner } from "../../components/ApiErrorBanner";
import { InfoTip } from "../../components/InfoTip";
import { StatusBadge } from "../../components/StatusBadge";
import {
  selectCurrentUser,
  selectSessionStatus,
} from "../../features/auth/authSlice";
import { hasPermission } from "../../features/auth/authUtils";
import { createBatchBooking } from "../../features/bookings/bookingApi";
import type { BatchBookingResponse } from "../../features/bookings/bookingTypes";
import { formatTimeWindow, formatVnd } from "../../utils/formatters";
import { getPublicServiceById, getServiceAvailability } from "./catalogApi";
import type {
  ServiceAvailabilityResponse,
  ServiceDetail,
  ServiceUnitRef,
  ServiceUpcomingSchedule,
} from "./catalogTypes";
import {
  buildInitialBatchSelectionItem,
  buildLocalWeekDays,
  computeBatchSummary,
  DAY_PERIODS,
  getLocalDayKey,
  getScheduleBlockReason,
  groupDaySlotsByUnitAndPeriod,
  isScheduleBookable,
  isServiceAvailable,
  MAX_BATCH_SLOTS,
  pruneAndClampBatchItems,
  updateBatchItem,
} from "./serviceBookingUtils";
import type { BatchSelectionItem, DayPeriod } from "./serviceBookingUtils";

const STALE_SLOT_ERROR_CODES = new Set([
  "INSUFFICIENT_CAPACITY",
  "SLOT_NOT_EMPTY",
  "INACTIVE_SCHEDULE",
  "INACTIVE_SERVICE_UNIT",
  "INACTIVE_SERVICE",
  "INACTIVE_PROVIDER",
  "INACTIVE_CATEGORY",
  "PAST_SCHEDULE",
  "SCHEDULE_NOT_FOUND",
]);

const PERIOD_LABELS: Readonly<Record<DayPeriod, string>> = {
  MORNING: "Morning",
  AFTERNOON: "Afternoon",
  EVENING: "Evening",
};

const clockFormatter = new Intl.DateTimeFormat("en-US", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function formatClockWindow(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return "Invalid time";
  }
  return `${clockFormatter.format(start)}–${clockFormatter.format(end)}`;
}

function mergeSlotCache(
  previous: ReadonlyMap<string, ServiceUpcomingSchedule>,
  response: ServiceAvailabilityResponse,
  weekStartIso: string,
  weekEndIso: string,
): Map<string, ServiceUpcomingSchedule> {
  const weekStartMs = Date.parse(weekStartIso);
  const weekEndMs = Date.parse(weekEndIso);
  const activeUnitIds = new Set(
    response.serviceUnits.filter((unit) => unit.isActive).map((u) => u.id),
  );
  const next = new Map<string, ServiceUpcomingSchedule>();

  for (const [slotId, slot] of previous.entries()) {
    const startMs = Date.parse(slot.startTime);
    const inRefreshedWindow =
      Number.isFinite(startMs) &&
      startMs >= weekStartMs &&
      startMs <= weekEndMs;
    if (!inRefreshedWindow && activeUnitIds.has(slot.serviceUnitId)) {
      next.set(slotId, slot);
    }
  }

  for (const slot of response.slots) {
    next.set(slot.id, slot);
  }
  return next;
}

interface ServiceLoadState {
  key: string;
  service: ServiceDetail | null;
  error: ApiErrorInfo | null;
  isNotFound: boolean;
}

interface AvailabilityLoadState {
  key: string;
  data: ServiceAvailabilityResponse | null;
  error: ApiErrorInfo | null;
  isNotFound: boolean;
}

interface BatchSubmitState {
  serviceId: string;
  isSubmitting: boolean;
  error: ApiErrorInfo | null;
  createdBatch: BatchBookingResponse | null;
}

export function ServiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  return <ServiceDetailView key={id ?? ""} id={id} />;
}

function ServiceDetailView({ id }: { id: string | undefined }) {
  const location = useLocation();
  const sessionStatus = useAppSelector(selectSessionStatus);
  const currentUser = useAppSelector(selectCurrentUser);

  const [reloadTick, setReloadTick] = useState(0);
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [isTrayExpanded, setIsTrayExpanded] = useState(true);
  const [referenceNowMs, setReferenceNowMs] = useState(() => Date.now());

  const [loadState, setLoadState] = useState<ServiceLoadState | null>(null);
  const [availabilityState, setAvailabilityState] =
    useState<AvailabilityLoadState | null>(null);

  const [knownSlotsMap, setKnownSlotsMap] = useState<
    Map<string, ServiceUpcomingSchedule>
  >(() => new Map());
  const [knownUnitsMap, setKnownUnitsMap] = useState<
    Map<string, ServiceUnitRef>
  >(() => new Map());
  const [selectedItems, setSelectedItems] = useState<BatchSelectionItem[]>([]);
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);
  const [submitState, setSubmitState] = useState<BatchSubmitState | null>(null);

  const activeServiceIdRef = useRef<string | undefined>(id);
  useEffect(() => {
    activeServiceIdRef.current = id;
  }, [id]);

  const weekDays = useMemo(
    () => buildLocalWeekDays(weekOffset, referenceNowMs),
    [referenceNowMs, weekOffset],
  );
  const weekStartIso = weekDays[0].startIso;
  const weekEndIso = weekDays[6].endIso;

  const serviceRequestKey = id ? `${id}::${reloadTick}` : null;
  const availRequestKey = id ? `${id}::${reloadTick}::${weekOffset}` : null;

  const canCreateBooking =
    sessionStatus === "authenticated" &&
    hasPermission(currentUser?.permissions, "booking:create");
  const canReadOwnBookings =
    sessionStatus === "authenticated" &&
    hasPermission(currentUser?.permissions, "booking:read_own");

  const activeSubmitState =
    id && submitState?.serviceId === id ? submitState : null;
  const isSubmitting = activeSubmitState?.isSubmitting ?? false;
  const submitError = activeSubmitState?.error ?? null;
  const createdBatch = activeSubmitState?.createdBatch ?? null;

  useEffect(() => {
    if (!id || !serviceRequestKey) {
      return;
    }

    let cancelled = false;
    void getPublicServiceById(id)
      .then((detail) => {
        if (cancelled) return;
        setLoadState({
          key: serviceRequestKey,
          service: detail,
          error: null,
          isNotFound: false,
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const normalized = extractApiError(error);
        const notFound =
          normalized.statusCode === 404 ||
          normalized.code === "SERVICE_NOT_FOUND";
        setLoadState({
          key: serviceRequestKey,
          service: null,
          error: notFound ? null : normalized,
          isNotFound: notFound,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [id, serviceRequestKey]);

  useEffect(() => {
    if (!id || !availRequestKey) {
      return;
    }

    let cancelled = false;
    void getServiceAvailability(id, { from: weekStartIso, to: weekEndIso })
      .then((res) => {
        if (cancelled) return;
        setReferenceNowMs(Date.now());
        setAvailabilityState({
          key: availRequestKey,
          data: res,
          error: null,
          isNotFound: false,
        });
        setKnownSlotsMap((prev) =>
          mergeSlotCache(prev, res, weekStartIso, weekEndIso),
        );
        setKnownUnitsMap((prev) => {
          const next = new Map(prev);
          for (const unit of res.serviceUnits) {
            next.set(unit.id, unit);
          }
          return next;
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const normalized = extractApiError(error);
        const notFound =
          normalized.statusCode === 404 ||
          normalized.code === "SERVICE_NOT_FOUND";
        setAvailabilityState({
          key: availRequestKey,
          data: null,
          error: notFound ? null : normalized,
          isNotFound: notFound,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [availRequestKey, id, weekEndIso, weekStartIso]);

  const isServiceLoading =
    serviceRequestKey !== null && loadState?.key !== serviceRequestKey;
  const activeServiceState =
    serviceRequestKey !== null && loadState?.key === serviceRequestKey
      ? loadState
      : null;

  const isAvailLoading =
    availRequestKey !== null && availabilityState?.key !== availRequestKey;
  const activeAvailState =
    availRequestKey !== null && availabilityState?.key === availRequestKey
      ? availabilityState
      : null;

  const isNotFound =
    !id ||
    Boolean(activeServiceState?.isNotFound) ||
    Boolean(activeAvailState?.isNotFound);
  const serviceError = activeServiceState?.error ?? null;
  const availError = activeAvailState?.error ?? null;
  const service = activeServiceState?.service ?? null;
  const availability = activeAvailState?.data ?? null;
  const isServiceBookable = service ? isServiceAvailable(service) : false;

  const weekSlotsByDayKey = useMemo(() => {
    const grouped = new Map<string, ServiceUpcomingSchedule[]>();
    for (const day of weekDays) {
      grouped.set(day.dayKey, []);
    }
    if (!availability) {
      return grouped;
    }
    for (const slot of availability.slots) {
      const key = getLocalDayKey(slot.startTime);
      const list = grouped.get(key);
      if (list) {
        list.push(slot);
      }
    }
    return grouped;
  }, [availability, weekDays]);

  const defaultDayKey = useMemo(() => {
    if (!service || !availability) {
      return weekDays[0].dayKey;
    }
    const firstBookableDay = weekDays.find((day) =>
      (weekSlotsByDayKey.get(day.dayKey) ?? []).some((slot) =>
        isScheduleBookable(slot, service.bookingMode, referenceNowMs, true),
      ),
    );
    return firstBookableDay?.dayKey ?? weekDays[0].dayKey;
  }, [availability, referenceNowMs, service, weekDays, weekSlotsByDayKey]);

  const effectiveSelectedDayKey =
    selectedDayKey && weekDays.some((day) => day.dayKey === selectedDayKey)
      ? selectedDayKey
      : defaultDayKey;

  const selectedDaySlots = useMemo(
    () => weekSlotsByDayKey.get(effectiveSelectedDayKey) ?? [],
    [effectiveSelectedDayKey, weekSlotsByDayKey],
  );

  const matrixRows = useMemo(() => {
    if (!availability) {
      return [];
    }
    return groupDaySlotsByUnitAndPeriod(
      availability.serviceUnits,
      selectedDaySlots,
    );
  }, [availability, selectedDaySlots]);

  const selectedIdsSet = useMemo(
    () => new Set(selectedItems.map((item) => item.scheduleId)),
    [selectedItems],
  );

  const batchSummary = useMemo(() => {
    if (!service) {
      return {
        resolvedItems: [],
        totalAmount: 0,
        totalReservedSeats: 0,
        within24hCount: 0,
        hasInvalidItems: false,
        requestItems: [],
      };
    }
    return computeBatchSummary({
      items: selectedItems,
      slotMap: knownSlotsMap,
      unitPrice: service.price,
      bookingMode: service.bookingMode,
      nowMs: referenceNowMs,
      isServiceBookable,
    });
  }, [
    isServiceBookable,
    knownSlotsMap,
    referenceNowMs,
    selectedItems,
    service,
  ]);

  const clearSubmitFeedback = () => {
    setSelectionNotice(null);
    if (!id) return;
    setSubmitState((prev) =>
      prev && prev.serviceId === id && (prev.error || prev.createdBatch)
        ? { ...prev, error: null, createdBatch: null }
        : prev,
    );
  };

  const handleToggleSlot = (slot: ServiceUpcomingSchedule) => {
    if (
      isSubmitting ||
      !service ||
      !isServiceBookable ||
      !isScheduleBookable(slot, service.bookingMode, undefined, true)
    ) {
      return;
    }
    clearSubmitFeedback();

    if (selectedIdsSet.has(slot.id)) {
      setSelectedItems((prev) =>
        prev.filter((item) => item.scheduleId !== slot.id),
      );
      return;
    }

    if (selectedItems.length >= MAX_BATCH_SLOTS) {
      setSelectionNotice(
        `You can select up to ${MAX_BATCH_SLOTS} slots in one booking.`,
      );
      return;
    }

    setKnownSlotsMap((prev) => {
      const next = new Map(prev);
      next.set(slot.id, slot);
      return next;
    });
    setSelectedItems((prev) => [
      ...prev,
      buildInitialBatchSelectionItem(slot, service.bookingMode),
    ]);
    setIsTrayExpanded(true);
  };

  const refreshAvailability = async (targetService: ServiceDetail) => {
    try {
      const res = await getServiceAvailability(targetService.id, {
        from: weekStartIso,
        to: weekEndIso,
      });
      if (activeServiceIdRef.current !== targetService.id || !availRequestKey) {
        return;
      }

      const nowMs = Date.now();
      setReferenceNowMs(nowMs);
      const nextSlotMap = mergeSlotCache(
        knownSlotsMap,
        res,
        weekStartIso,
        weekEndIso,
      );
      setAvailabilityState({
        key: availRequestKey,
        data: res,
        error: null,
        isNotFound: false,
      });
      setKnownSlotsMap(nextSlotMap);
      setKnownUnitsMap((prev) => {
        const next = new Map(prev);
        for (const unit of res.serviceUnits) {
          next.set(unit.id, unit);
        }
        return next;
      });
      setSelectedItems((prev) =>
        pruneAndClampBatchItems(
          prev,
          nextSlotMap,
          targetService.bookingMode,
          nowMs,
          isServiceAvailable(targetService),
        ),
      );
    } catch {
      // Preserve current booking receipt or error feedback if background availability refresh fails.
    }
  };

  const handleCreateBatchBooking = async () => {
    if (
      !service ||
      !isServiceBookable ||
      !canCreateBooking ||
      isSubmitting ||
      batchSummary.requestItems.length === 0 ||
      batchSummary.hasInvalidItems
    ) {
      return;
    }

    setSelectionNotice(null);
    setSubmitState({
      serviceId: service.id,
      isSubmitting: true,
      error: null,
      createdBatch: null,
    });

    try {
      const batch = await createBatchBooking({
        items: batchSummary.requestItems,
      });

      if (activeServiceIdRef.current !== service.id) {
        return;
      }

      setSelectedItems([]);
      setSubmitState({
        serviceId: service.id,
        isSubmitting: false,
        error: null,
        createdBatch: batch,
      });
      await refreshAvailability(service);
    } catch (error: unknown) {
      if (activeServiceIdRef.current !== service.id) {
        return;
      }

      const normalized = extractApiError(error);
      setSubmitState({
        serviceId: service.id,
        isSubmitting: false,
        error: normalized,
        createdBatch: null,
      });

      if (
        STALE_SLOT_ERROR_CODES.has(normalized.code) ||
        normalized.statusCode === 409
      ) {
        await refreshAvailability(service);
      }
    }
  };

  if (isServiceLoading) {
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

  if (serviceError || !service) {
    return (
      <div className="space-y-4 text-left">
        <Link
          to="/#catalog-explorer"
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
        >
          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>Back to services</span>
        </Link>
        {serviceError && <ApiErrorBanner error={serviceError} />}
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

  const bookingActionControl =
    sessionStatus !== "authenticated" ? (
      <Link
        to="/login"
        state={{ from: location }}
        className="inline-flex min-h-[40px] w-full items-center justify-center rounded-[4px] bg-[var(--accent)] px-4 text-[14px] font-medium text-white hover:bg-[var(--accent-hover)] sm:w-auto"
      >
        Sign in to book
      </Link>
    ) : canCreateBooking ? (
      <button
        type="button"
        disabled={
          isSubmitting ||
          selectedItems.length === 0 ||
          batchSummary.hasInvalidItems
        }
        onClick={() => void handleCreateBatchBooking()}
        className="inline-flex min-h-[40px] w-full items-center justify-center rounded-[4px] bg-[var(--accent)] px-5 text-[14px] font-medium text-white hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
      >
        {isSubmitting ? "Booking..." : "Book selected"}
      </button>
    ) : (
      <p className="rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--ink-muted)]">
        Booking unavailable for this account.
      </p>
    );

  const weekSlotTotal = availability?.slots.length ?? 0;

  return (
    <div className="space-y-6 pb-28 text-left">
      <div>
        <Link
          to="/#catalog-explorer"
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
        >
          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>Back to services</span>
        </Link>
      </div>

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
          <p className="mt-2.5 max-w-[65ch] text-[15px] leading-[1.5] text-[var(--ink-muted)]">
            {service.description}
          </p>
        )}

        <div className="mt-5 grid gap-5 border-t border-[var(--border-rule)] pt-4 lg:grid-cols-2">
          <dl className="grid gap-4 sm:grid-cols-3">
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
                  {service.capacity} {service.capacity === 1 ? "seat" : "seats"}
                </span>
              </dd>
            </div>
          </dl>

          <div className="space-y-1.5 border-t border-[var(--border-rule)] pt-4 text-[14px] lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
            <p className="text-[12px] font-medium text-[var(--ink-muted)]">
              Venue
            </p>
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
        </div>
      </section>

      <section className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
              Available times
            </h2>
            <InfoTip label="Booking mode details">
              Shared books individual seats. Private reserves every seat in the
              slot.
            </InfoTip>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="tabular-nums text-[13px] text-[var(--ink-muted)]">
              {weekSlotTotal} {weekSlotTotal === 1 ? "slot" : "slots"} this week
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Previous 7 days"
                disabled={weekOffset === 0}
                onClick={() => {
                  setWeekOffset((prev) => Math.max(0, prev - 1));
                  setSelectedDayKey(null);
                }}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ChevronLeft size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>Prev</span>
              </button>
              <span className="tabular-nums px-1.5 text-[13px] font-medium text-[var(--ink-primary)]">
                {weekDays[0].shortDate} – {weekDays[6].shortDate}
              </span>
              <button
                type="button"
                aria-label="Next 7 days"
                onClick={() => {
                  setWeekOffset((prev) => prev + 1);
                  setSelectedDayKey(null);
                }}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
              >
                <span>Next</span>
                <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </div>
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
              Pending or early cancellations (24+ hours ahead) carry a 0% fee.
            </li>
            <li>
              Confirmed cancellations within 24 hours of start time carry a 50%
              fee.
            </li>
          </ul>
        </details>

        <div
          role="tablist"
          aria-label="Days in week"
          className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-7"
        >
          {weekDays.map((day) => {
            const count = (weekSlotsByDayKey.get(day.dayKey) ?? []).length;
            const isSelectedDay = day.dayKey === effectiveSelectedDayKey;
            return (
              <button
                key={day.dayKey}
                type="button"
                role="tab"
                aria-selected={isSelectedDay}
                onClick={() => setSelectedDayKey(day.dayKey)}
                className={`flex flex-col items-start rounded-[4px] border px-3 py-2 text-left transition-colors ${
                  isSelectedDay
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink-primary)]"
                    : "border-[var(--border-rule)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                }`}
              >
                <span className="text-[12px] font-semibold">{day.label}</span>
                <span className="tabular-nums text-[12px] text-[var(--ink-muted)]">
                  {day.shortDate}
                </span>
                <span className="tabular-nums mt-1 text-[11px] font-medium text-[var(--ink-muted)]">
                  {count} {count === 1 ? "slot" : "slots"}
                </span>
              </button>
            );
          })}
        </div>

        {isAvailLoading ? (
          <div className="mt-4 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] p-4 text-[14px] text-[var(--ink-muted)]">
            Loading available times...
          </div>
        ) : availError ? (
          <div className="mt-4 space-y-3">
            <ApiErrorBanner error={availError} />
            <button
              type="button"
              onClick={() => setReloadTick((prev) => prev + 1)}
              className="inline-flex min-h-[36px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3.5 text-[13px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
            >
              Retry
            </button>
          </div>
        ) : selectedDaySlots.length === 0 ? (
          <p className="mt-4 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] p-4 text-[14px] text-[var(--ink-muted)]">
            No times available on this day.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <div className="min-w-[600px] divide-y divide-[var(--border-rule)] rounded-[6px] border border-[var(--border-rule)]">
              <div className="grid grid-cols-[160px_repeat(3,minmax(0,1fr))] bg-[var(--bg-ground)] text-[12px] font-medium text-[var(--ink-muted)]">
                <div className="px-3.5 py-2.5">Unit</div>
                {DAY_PERIODS.map((period) => (
                  <div
                    key={period}
                    className="border-l border-[var(--border-rule)] px-3.5 py-2.5"
                  >
                    {PERIOD_LABELS[period]}
                  </div>
                ))}
              </div>

              {matrixRows.map((row) => (
                <div
                  key={row.unit.id}
                  data-testid={`unit-matrix-row-${row.unit.id}`}
                  className="grid grid-cols-[160px_repeat(3,minmax(0,1fr))] bg-[var(--bg-surface)]"
                >
                  <div className="px-3.5 py-3 text-[13px] font-semibold text-[var(--ink-primary)]">
                    {row.unit.name}
                  </div>
                  {DAY_PERIODS.map((period) => {
                    const cellSlots = row.periods[period];
                    return (
                      <div
                        key={period}
                        className="flex flex-wrap content-start gap-2 border-l border-[var(--border-rule)] p-3"
                      >
                        {cellSlots.length === 0 ? (
                          <span className="text-[12px] text-[var(--ink-muted)]">
                            None
                          </span>
                        ) : (
                          cellSlots.map((slot) => {
                            const blockReason = getScheduleBlockReason(
                              slot,
                              service.bookingMode,
                              undefined,
                              isServiceBookable,
                            );
                            const bookable = blockReason === null;
                            const isSelected =
                              bookable && selectedIdsSet.has(slot.id);

                            return (
                              <button
                                key={slot.id}
                                type="button"
                                disabled={!bookable || isSubmitting}
                                aria-pressed={isSelected}
                                title={blockReason ?? undefined}
                                onClick={() => handleToggleSlot(slot)}
                                className={`flex flex-col items-start rounded-[4px] border px-3 py-2 text-left transition-colors ${
                                  isSelected
                                    ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                                    : "border-[var(--border-rule)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                                } disabled:cursor-not-allowed disabled:bg-[var(--bg-ground)] disabled:opacity-65`}
                              >
                                <span className="tabular-nums text-[13px] font-semibold text-[var(--ink-primary)]">
                                  {formatClockWindow(
                                    slot.startTime,
                                    slot.endTime,
                                  )}
                                </span>
                                <span className="tabular-nums text-[12px] text-[var(--ink-muted)]">
                                  {slot.remainingSeats} / {slot.capacity} left
                                </span>
                                {blockReason && (
                                  <span className="mt-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
                                    {blockReason}
                                  </span>
                                )}
                              </button>
                            );
                          })
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <aside
        data-testid="batch-summary-tray"
        className="sticky bottom-0 z-20 rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-4 sm:p-5"
      >
        {submitError && <ApiErrorBanner error={submitError} className="mb-3" />}

        {selectionNotice && (
          <div
            role="alert"
            className="mb-3 rounded-[4px] border border-[var(--ochre-border)] bg-[var(--ochre-soft)] px-3.5 py-2 text-[13px] font-medium text-[var(--ochre)]"
          >
            {selectionNotice}
          </div>
        )}

        {createdBatch && (
          <div
            role="status"
            aria-live="polite"
            className="mb-3 rounded-[6px] border border-[var(--accent-border)] bg-[var(--accent-soft)] p-3.5 text-[14px] text-[var(--ink-primary)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-[var(--ink-primary)]">
                <CheckCircle2
                  size={16}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="shrink-0 text-[var(--accent)]"
                />
                <span>
                  Booked {createdBatch.bookings.length}{" "}
                  {createdBatch.bookings.length === 1 ? "slot" : "slots"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge
                  status={createdBatch.bookings[0]?.status ?? "PENDING"}
                />
                <span className="tabular-nums font-semibold text-[var(--ink-primary)]">
                  {formatVnd(createdBatch.totalAmount)}
                </span>
              </div>
            </div>

            {canReadOwnBookings && (
              <Link
                to="/customer/bookings"
                className="mt-2.5 inline-flex min-h-[34px] items-center rounded-[4px] border border-[var(--accent-border)] bg-[var(--bg-surface)] px-3 text-[13px] font-medium text-[var(--accent)] hover:bg-[var(--bg-subtle)]"
              >
                View my bookings
              </Link>
            )}
          </div>
        )}

        {!isServiceBookable ? (
          <p className="rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] px-3.5 py-2.5 text-[14px] text-[var(--ink-muted)]">
            Service currently unavailable.
          </p>
        ) : selectedItems.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[14px] text-[var(--ink-muted)]">
              Select one or more time slots to book.
            </p>
            {bookingActionControl}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                aria-expanded={isTrayExpanded}
                onClick={() => setIsTrayExpanded((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[var(--ink-primary)] hover:text-[var(--accent)]"
              >
                <span>
                  {selectedItems.length}{" "}
                  {selectedItems.length === 1 ? "slot" : "slots"} selected
                </span>
                {isTrayExpanded ? (
                  <ChevronDown
                    size={16}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                ) : (
                  <ChevronUp size={16} strokeWidth={1.75} aria-hidden="true" />
                )}
              </button>
              <span className="tabular-nums text-[14px] text-[var(--ink-muted)]">
                {batchSummary.totalReservedSeats}{" "}
                {batchSummary.totalReservedSeats === 1 ? "seat" : "seats"}
              </span>
            </div>

            {isTrayExpanded && (
              <div className="max-h-[45vh] space-y-2.5 overflow-y-auto border-t border-[var(--border-rule)] pt-3 lg:max-h-[320px]">
                {batchSummary.resolvedItems.map(({ item, slot, preview }) => {
                  const unitName =
                    knownUnitsMap.get(slot.serviceUnitId)?.name ?? "Unit";
                  const clockWindow = formatClockWindow(
                    slot.startTime,
                    slot.endTime,
                  );
                  const itemLabel = `${unitName} ${clockWindow}`;

                  return (
                    <div
                      key={slot.id}
                      data-testid={`tray-item-${slot.id}`}
                      className="flex flex-col gap-2.5 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="text-[13px] font-semibold text-[var(--ink-primary)]">
                          {unitName}
                        </p>
                        <p className="tabular-nums text-[12px] text-[var(--ink-muted)]">
                          {formatTimeWindow(slot.startTime, slot.endTime)}
                        </p>
                        {service.bookingMode === "BOTH" && (
                          <div className="pt-0.5">
                            <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] font-medium text-[var(--ink-primary)]">
                              <input
                                type="checkbox"
                                disabled={isSubmitting || !preview.canBuyout}
                                checked={
                                  item.buyoutSelected && preview.canBuyout
                                }
                                onChange={(event) => {
                                  clearSubmitFeedback();
                                  setSelectedItems((prev) =>
                                    updateBatchItem(
                                      prev,
                                      slot.id,
                                      { buyoutSelected: event.target.checked },
                                      knownSlotsMap,
                                      service.bookingMode,
                                    ),
                                  );
                                }}
                                className="h-4 w-4 accent-[var(--accent)]"
                              />
                              <span>Book entire slot</span>
                            </label>
                            {!preview.canBuyout && (
                              <p className="text-[11px] text-[var(--ink-muted)]">
                                Unavailable once seats are reserved.
                              </p>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label={`Decrease quantity for ${itemLabel}`}
                            disabled={isSubmitting || preview.quantity <= 1}
                            onClick={() => {
                              clearSubmitFeedback();
                              setSelectedItems((prev) =>
                                updateBatchItem(
                                  prev,
                                  slot.id,
                                  { quantity: preview.quantity - 1 },
                                  knownSlotsMap,
                                  service.bookingMode,
                                ),
                              );
                            }}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Minus
                              size={14}
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                          </button>

                          <input
                            type="number"
                            aria-label={`${preview.isExclusive ? "Party size" : "Seats"} for ${itemLabel}`}
                            disabled={isSubmitting}
                            min={1}
                            max={preview.maxQuantity}
                            value={preview.quantity}
                            onChange={(event) => {
                              const parsed = Number(event.target.value);
                              clearSubmitFeedback();
                              setSelectedItems((prev) =>
                                updateBatchItem(
                                  prev,
                                  slot.id,
                                  {
                                    quantity: Number.isFinite(parsed)
                                      ? parsed
                                      : 1,
                                  },
                                  knownSlotsMap,
                                  service.bookingMode,
                                ),
                              );
                            }}
                            className="tabular-nums h-8 w-14 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-1.5 text-center text-[13px] text-[var(--ink-primary)]"
                          />

                          <button
                            type="button"
                            aria-label={`Increase quantity for ${itemLabel}`}
                            disabled={
                              isSubmitting ||
                              preview.quantity >= preview.maxQuantity
                            }
                            onClick={() => {
                              clearSubmitFeedback();
                              setSelectedItems((prev) =>
                                updateBatchItem(
                                  prev,
                                  slot.id,
                                  { quantity: preview.quantity + 1 },
                                  knownSlotsMap,
                                  service.bookingMode,
                                ),
                              );
                            }}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <Plus
                              size={14}
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                          </button>
                        </div>

                        <span className="tabular-nums min-w-[90px] text-right text-[13px] font-semibold text-[var(--ink-primary)]">
                          {formatVnd(preview.totalPrice)}
                        </span>

                        <button
                          type="button"
                          aria-label={`Remove ${itemLabel}`}
                          disabled={isSubmitting}
                          onClick={() => {
                            clearSubmitFeedback();
                            setSelectedItems((prev) =>
                              prev.filter(
                                (entry) => entry.scheduleId !== slot.id,
                              ),
                            );
                          }}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:border-[var(--border-strong)] hover:text-[var(--brick)]"
                        >
                          <Trash2
                            size={14}
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {batchSummary.within24hCount > 0 && (
              <p className="rounded-[4px] border border-[var(--ochre-border)] bg-[var(--ochre-soft)] px-3 py-2 text-[12px] font-medium text-[var(--ochre)]">
                {batchSummary.within24hCount} selected{" "}
                {batchSummary.within24hCount === 1
                  ? "slot starts"
                  : "slots start"}{" "}
                within 24 hours: 50% late cancellation fee applies after
                confirmation.
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-rule)] pt-3">
              <div>
                <p className="text-[12px] font-medium text-[var(--ink-muted)]">
                  Total
                </p>
                <p
                  data-testid="batch-total-amount"
                  className="tabular-nums text-[19px] font-semibold text-[var(--ink-primary)]"
                >
                  {formatVnd(batchSummary.totalAmount)}
                </p>
              </div>
              {bookingActionControl}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
