import { CalendarPlus, Lock, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { extractApiError } from "../../api/errors";
import type { ApiErrorInfo } from "../../api/errors";
import { useAppSelector } from "../../app/hooks";
import { ApiErrorBanner } from "../../components/ApiErrorBanner";
import { InfoTip } from "../../components/InfoTip";
import { PaginationControls } from "../../components/PaginationControls";
import { StatusBadge } from "../../components/StatusBadge";
import { formatDateTime, formatTimeWindow } from "../../utils/formatters";
import { selectCurrentUser } from "../auth/authSlice";
import { hasPermission } from "../auth/authUtils";
import {
  createSchedule,
  listManageProviders,
  listManageSchedules,
  listManageServices,
  listPublicProviders,
  listPublicServices,
  updateSchedule,
  updateScheduleStatus,
} from "../catalog/catalogApi";
import type {
  PaginationMeta,
  Provider,
  ScheduleSummary,
  ServiceSummary,
} from "../catalog/catalogTypes";
import {
  createEmptyMeta,
  MAX_SERVICE_CAPACITY,
  parseActiveStatusFilter,
  STAFF_PAGE_SIZE,
} from "./catalogFormUtils";
import type { ActiveStatusFilter } from "./catalogFormUtils";
import {
  buildScheduleUpdatePayload,
  computeDefaultEndIso,
  nextUpcomingWholeHourMs,
  parseDateTimeLocalToMs,
  toDateTimeLocalInput,
} from "./staffScheduleUtils";

interface SchedulesFetchState {
  key: string;
  items: ScheduleSummary[];
  meta: PaginationMeta;
  error: ApiErrorInfo | null;
}

/** Live Staff/Admin schedule console with duration defaults and booking-locked time guards. */
export function StaffSchedulesPage() {
  const [searchParams] = useSearchParams();
  const initialServiceId = searchParams.get("serviceId")?.trim() ?? "";
  const currentUser = useAppSelector(selectCurrentUser);
  const permissions = currentUser?.permissions;

  const canManageServices = hasPermission(permissions, "service:manage");
  const canManageProviders = hasPermission(permissions, "provider:manage");

  const [services, setServices] = useState<ServiceSummary[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);

  const [serviceFilter, setServiceFilter] = useState(initialServiceId);
  const [unitFilter, setUnitFilter] = useState("");
  const [providerFilter, setProviderFilter] = useState("");
  const [activeFilter, setActiveFilter] = useState<ActiveStatusFilter>("");
  const [fromLocal, setFromLocal] = useState("");
  const [toLocal, setToLocal] = useState("");
  const [page, setPage] = useState(1);
  const [reloadTick, setReloadTick] = useState(0);

  const [fetchState, setFetchState] = useState<SchedulesFetchState | null>(
    null,
  );
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<ApiErrorInfo | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [createServiceSelection, setCreateServiceSelection] =
    useState(initialServiceId);
  const [createUnitSelection, setCreateUnitSelection] = useState("");
  const [createStartLocal, setCreateStartLocal] = useState(() =>
    toDateTimeLocalInput(nextUpcomingWholeHourMs(Date.now(), 24)),
  );
  const [createEndOverrideLocal, setCreateEndOverrideLocal] = useState("");
  const [createCapacityInput, setCreateCapacityInput] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [createValidationError, setCreateValidationError] = useState<
    string | null
  >(null);
  const [createApiError, setCreateApiError] = useState<ApiErrorInfo | null>(
    null,
  );

  const [editingSlot, setEditingSlot] = useState<ScheduleSummary | null>(null);
  const [editStartLocal, setEditStartLocal] = useState("");
  const [editEndLocal, setEditEndLocal] = useState("");
  const [editCapacityInput, setEditCapacityInput] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editValidationError, setEditValidationError] = useState<string | null>(
    null,
  );
  const [editApiError, setEditApiError] = useState<ApiErrorInfo | null>(null);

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
        if (cancelled) return;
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

  const creatableServices = useMemo(
    () =>
      services.filter(
        (service) =>
          service.isActive &&
          service.provider.isActive &&
          service.category.isActive,
      ),
    [services],
  );

  const effectiveCreateServiceId = creatableServices.some(
    (service) => service.id === createServiceSelection,
  )
    ? createServiceSelection
    : (creatableServices[0]?.id ?? "");

  const selectedCreateService = useMemo(
    () =>
      creatableServices.find(
        (service) => service.id === effectiveCreateServiceId,
      ) ?? null,
    [creatableServices, effectiveCreateServiceId],
  );

  const activeUnitsForCreate = useMemo(
    () =>
      selectedCreateService?.serviceUnits.filter((unit) => unit.isActive) ?? [],
    [selectedCreateService],
  );

  const effectiveCreateUnitId = activeUnitsForCreate.some(
    (unit) => unit.id === createUnitSelection,
  )
    ? createUnitSelection
    : (activeUnitsForCreate[0]?.id ?? "");

  const filterUnitOptions = useMemo(() => {
    if (serviceFilter) {
      const target = services.find((service) => service.id === serviceFilter);
      return (target?.serviceUnits ?? []).map((unit) => ({
        id: unit.id,
        label: unit.name,
      }));
    }
    return services.flatMap((service) =>
      service.serviceUnits.map((unit) => ({
        id: unit.id,
        label: `${unit.name} (${service.name})`,
      })),
    );
  }, [serviceFilter, services]);

  const effectiveUnitFilter = filterUnitOptions.some(
    (unit) => unit.id === unitFilter,
  )
    ? unitFilter
    : "";

  const autoCalculatedEndIso = useMemo(
    () =>
      selectedCreateService
        ? computeDefaultEndIso(
            createStartLocal,
            selectedCreateService.durationMinutes,
          )
        : null,
    [createStartLocal, selectedCreateService],
  );

  const dateFilterError = useMemo(() => {
    const fromMs = fromLocal.trim() ? parseDateTimeLocalToMs(fromLocal) : null;
    const toMs = toLocal.trim() ? parseDateTimeLocalToMs(toLocal) : null;
    if (fromLocal.trim() && fromMs === null) {
      return "Enter a valid start filter date.";
    }
    if (toLocal.trim() && toMs === null) {
      return "Enter a valid end filter date.";
    }
    if (fromMs !== null && toMs !== null && fromMs > toMs) {
      return "From time cannot be after To time.";
    }
    return null;
  }, [fromLocal, toLocal]);

  const isActiveParam = parseActiveStatusFilter(activeFilter);
  const queryKey =
    dateFilterError === null
      ? JSON.stringify({
          serviceId: serviceFilter,
          serviceUnitId: effectiveUnitFilter,
          providerId: providerFilter,
          isActive: isActiveParam ?? null,
          from: fromLocal.trim(),
          to: toLocal.trim(),
          page,
          reloadTick,
        })
      : null;

  useEffect(() => {
    if (!queryKey) {
      return;
    }

    let cancelled = false;

    void listManageSchedules({
      serviceId: serviceFilter || undefined,
      serviceUnitId: effectiveUnitFilter || undefined,
      providerId: providerFilter || undefined,
      isActive: isActiveParam,
      from: fromLocal.trim() || undefined,
      to: toLocal.trim() || undefined,
      page,
      limit: STAFF_PAGE_SIZE,
    })
      .then((res) => {
        if (cancelled) return;
        setFetchState({
          key: queryKey,
          items: res.data,
          meta: res.meta,
          error: null,
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setFetchState({
          key: queryKey,
          items: [],
          meta: createEmptyMeta(),
          error: extractApiError(error),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [
    effectiveUnitFilter,
    fromLocal,
    isActiveParam,
    page,
    providerFilter,
    queryKey,
    serviceFilter,
    toLocal,
  ]);

  const isLoading = queryKey !== null && fetchState?.key !== queryKey;
  const activeData =
    queryKey !== null && fetchState?.key === queryKey ? fetchState : null;
  const schedules = activeData?.items ?? [];
  const meta = activeData?.meta ?? createEmptyMeta();
  const loadError = activeData?.error ?? null;

  const hasFilters = Boolean(
    serviceFilter ||
    effectiveUnitFilter ||
    providerFilter ||
    activeFilter ||
    fromLocal.trim() ||
    toLocal.trim(),
  );

  const resetFilters = () => {
    setServiceFilter("");
    setUnitFilter("");
    setProviderFilter("");
    setActiveFilter("");
    setFromLocal("");
    setToLocal("");
    setPage(1);
  };

  const handleCreateSlot = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreateValidationError(null);
    setCreateApiError(null);
    setActionNotice(null);

    if (!selectedCreateService) {
      setCreateValidationError("Select an active service.");
      return;
    }

    if (!effectiveCreateUnitId) {
      setCreateValidationError("Select an active unit.");
      return;
    }

    const startMs = parseDateTimeLocalToMs(createStartLocal);
    if (startMs === null) {
      setCreateValidationError("Enter a valid start time.");
      return;
    }

    const trimmedEnd = createEndOverrideLocal.trim();
    if (trimmedEnd) {
      const endMs = parseDateTimeLocalToMs(trimmedEnd);
      if (endMs === null || endMs <= startMs) {
        setCreateValidationError("End time must be after start time.");
        return;
      }
    }

    const trimmedCapacity = createCapacityInput.trim();
    let capacity: number | undefined;
    if (trimmedCapacity) {
      capacity = Number(trimmedCapacity);
      if (
        !Number.isSafeInteger(capacity) ||
        capacity < 1 ||
        capacity > MAX_SERVICE_CAPACITY
      ) {
        setCreateValidationError(
          `Capacity must be a whole number from 1 to ${MAX_SERVICE_CAPACITY.toLocaleString("en-US")}.`,
        );
        return;
      }
    }

    setIsCreating(true);
    try {
      await createSchedule({
        serviceUnitId: effectiveCreateUnitId,
        startTime: createStartLocal,
        endTime: trimmedEnd || undefined,
        capacity,
      });
      setCreateEndOverrideLocal("");
      setCreateCapacityInput("");
      setActionNotice("Schedule slot created.");
      setPage(1);
      setReloadTick((tick) => tick + 1);
    } catch (error: unknown) {
      setCreateApiError(extractApiError(error));
    } finally {
      setIsCreating(false);
    }
  };

  const openEditSlot = (slot: ScheduleSummary) => {
    setEditValidationError(null);
    setEditApiError(null);
    setActionNotice(null);
    setEditingSlot(slot);
    setEditStartLocal(toDateTimeLocalInput(slot.startTime));
    setEditEndLocal(toDateTimeLocalInput(slot.endTime));
    setEditCapacityInput(String(slot.capacity));
  };

  const handleSaveEditSlot = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    if (!editingSlot) return;

    setEditValidationError(null);
    setEditApiError(null);

    const buildResult = buildScheduleUpdatePayload(editingSlot, {
      startLocal: editStartLocal,
      endLocal: editEndLocal,
      capacityInput: editCapacityInput,
    });

    if ("error" in buildResult) {
      setEditValidationError(buildResult.error);
      return;
    }

    setIsSavingEdit(true);
    try {
      await updateSchedule(editingSlot.id, buildResult.payload);
      setEditingSlot(null);
      setActionNotice("Schedule slot saved.");
      setReloadTick((tick) => tick + 1);
    } catch (error: unknown) {
      setEditApiError(extractApiError(error));
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleToggleStatus = async (slot: ScheduleSummary) => {
    setActionError(null);
    setActionNotice(null);
    setTogglingId(slot.id);
    try {
      await updateScheduleStatus(slot.id, { isActive: !slot.isActive });
      setActionNotice(slot.isActive ? "Slot deactivated." : "Slot activated.");
      setReloadTick((tick) => tick + 1);
    } catch (error: unknown) {
      setActionError(extractApiError(error));
    } finally {
      setTogglingId(null);
    }
  };

  const isEditWindowLocked =
    editingSlot !== null && editingSlot.bookedCount > 0;

  return (
    <div className="space-y-6 text-left">
      <div className="space-y-1.5">
        <h1 className="text-[26px] leading-[1.2] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
          Schedules
        </h1>
        <p className="max-w-[60ch] text-[15px] text-[var(--ink-muted)]">
          Open time slots and adjust seat capacity.
        </p>
      </div>

      {actionNotice && (
        <div
          role="status"
          className="rounded-[6px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-3 text-[14px] font-medium text-[var(--accent)]"
        >
          {actionNotice}
        </div>
      )}

      <section
        data-testid="create-slot-panel"
        className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-rule)] pb-3.5">
          <h2 className="text-[19px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
            New schedule slot
          </h2>
          {selectedCreateService && (
            <span className="tabular-nums text-[13px] font-medium text-[var(--ink-muted)]">
              Default {selectedCreateService.durationMinutes} min,{" "}
              {selectedCreateService.capacity} seats
            </span>
          )}
        </div>

        {createValidationError && (
          <div
            role="alert"
            className="mt-3 rounded-[4px] border border-[var(--brick-border)] bg-[var(--brick-soft)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--brick)]"
          >
            {createValidationError}
          </div>
        )}

        {createApiError && (
          <ApiErrorBanner error={createApiError} className="mt-3" />
        )}

        <form
          noValidate
          onSubmit={(e) => void handleCreateSlot(e)}
          className="mt-4 space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <label
                htmlFor="create-slot-service"
                className="block text-[13px] font-medium text-[var(--ink-primary)]"
              >
                Service
              </label>
              <select
                id="create-slot-service"
                value={effectiveCreateServiceId}
                onChange={(event) => {
                  setCreateServiceSelection(event.target.value);
                  setCreateUnitSelection("");
                }}
                className="min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
              >
                {creatableServices.length === 0 ? (
                  <option value="">No active services</option>
                ) : (
                  creatableServices.map((service) => (
                    <option key={service.id} value={service.id}>
                      {service.name} ({service.durationMinutes} min,{" "}
                      {service.capacity} seats)
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="create-slot-unit"
                className="block text-[13px] font-medium text-[var(--ink-primary)]"
              >
                Unit
              </label>
              <select
                id="create-slot-unit"
                value={effectiveCreateUnitId}
                disabled={activeUnitsForCreate.length === 0}
                onChange={(event) => setCreateUnitSelection(event.target.value)}
                className="min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:bg-[var(--bg-ground)] disabled:opacity-70"
              >
                {activeUnitsForCreate.length === 0 ? (
                  <option value="">No active units</option>
                ) : (
                  activeUnitsForCreate.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="create-slot-start"
                className="block text-[13px] font-medium text-[var(--ink-primary)]"
              >
                Start time
              </label>
              <input
                id="create-slot-start"
                type="datetime-local"
                value={createStartLocal}
                onChange={(event) => setCreateStartLocal(event.target.value)}
                className="tabular-nums min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="create-slot-capacity"
                className="block text-[13px] font-medium text-[var(--ink-primary)]"
              >
                Capacity (optional)
              </label>
              <input
                id="create-slot-capacity"
                type="number"
                min={1}
                max={MAX_SERVICE_CAPACITY}
                placeholder={
                  selectedCreateService
                    ? `Default ${selectedCreateService.capacity}`
                    : "1"
                }
                value={createCapacityInput}
                onChange={(event) => setCreateCapacityInput(event.target.value)}
                className="tabular-nums min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="create-slot-end"
                className="block text-[13px] font-medium text-[var(--ink-primary)]"
              >
                End time (optional)
              </label>
              <input
                id="create-slot-end"
                type="datetime-local"
                value={createEndOverrideLocal}
                onChange={(event) =>
                  setCreateEndOverrideLocal(event.target.value)
                }
                className="tabular-nums min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
              />
            </div>

            <div className="space-y-1.5">
              <p className="text-[13px] font-medium text-[var(--ink-primary)]">
                Default end time
              </p>
              <div
                data-testid="auto-endtime-preview"
                className="tabular-nums flex min-h-[38px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] px-3 text-[14px] text-[var(--ink-primary)]"
              >
                {autoCalculatedEndIso
                  ? formatDateTime(autoCalculatedEndIso)
                  : "Select valid start time"}
              </div>
            </div>
          </div>

          {selectedCreateService && activeUnitsForCreate.length === 0 && (
            <p className="rounded-[4px] border border-[var(--ochre-border)] bg-[var(--ochre-soft)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--ochre)]">
              No active units for this service. Add or activate a unit before
              opening slots.
            </p>
          )}

          <button
            type="submit"
            disabled={
              isCreating ||
              creatableServices.length === 0 ||
              !effectiveCreateUnitId
            }
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[4px] bg-[var(--accent)] px-4 text-[14px] font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            <CalendarPlus size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>{isCreating ? "Creating..." : "Create slot"}</span>
          </button>
        </form>
      </section>

      {editingSlot && (
        <section
          data-testid="edit-slot-panel"
          className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-rule)] pb-3.5">
            <div>
              <h2 className="text-[19px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
                Edit slot: {editingSlot.service.name}
              </h2>
              <p className="mt-0.5 text-[13px] text-[var(--ink-muted)]">
                {editingSlot.serviceUnit.name},{" "}
                {editingSlot.service.provider.name}
              </p>
            </div>
            <span className="tabular-nums text-[13px] text-[var(--ink-muted)]">
              {editingSlot.bookedCount} / {editingSlot.capacity} booked
            </span>
          </div>

          {isEditWindowLocked && (
            <div className="mt-4 flex items-center gap-2 rounded-[4px] border border-[var(--ochre-border)] bg-[var(--ochre-soft)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--ochre)]">
              <Lock
                size={16}
                strokeWidth={1.75}
                aria-hidden="true"
                className="shrink-0"
              />
              <span>
                Time window locked ({editingSlot.bookedCount} booked{" "}
                {editingSlot.bookedCount === 1 ? "seat" : "seats"}).
              </span>
              <InfoTip label="Time window rules">
                <p>Times cannot change after bookings exist.</p>
              </InfoTip>
            </div>
          )}

          {editValidationError && (
            <div
              role="alert"
              className="mt-3 rounded-[4px] border border-[var(--brick-border)] bg-[var(--brick-soft)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--brick)]"
            >
              {editValidationError}
            </div>
          )}

          {editApiError && (
            <ApiErrorBanner error={editApiError} className="mt-3" />
          )}

          <form
            noValidate
            onSubmit={(e) => void handleSaveEditSlot(e)}
            className="mt-4 space-y-4"
          >
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="edit-slot-start"
                  className="block text-[13px] font-medium text-[var(--ink-primary)]"
                >
                  Start time
                </label>
                <input
                  id="edit-slot-start"
                  type="datetime-local"
                  disabled={isEditWindowLocked}
                  value={editStartLocal}
                  onChange={(event) => setEditStartLocal(event.target.value)}
                  className="tabular-nums min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:bg-[var(--bg-ground)] disabled:opacity-70"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="edit-slot-end"
                  className="block text-[13px] font-medium text-[var(--ink-primary)]"
                >
                  End time
                </label>
                <input
                  id="edit-slot-end"
                  type="datetime-local"
                  disabled={isEditWindowLocked}
                  value={editEndLocal}
                  onChange={(event) => setEditEndLocal(event.target.value)}
                  className="tabular-nums min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)] disabled:cursor-not-allowed disabled:bg-[var(--bg-ground)] disabled:opacity-70"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="edit-slot-capacity"
                  className="block text-[13px] font-medium text-[var(--ink-primary)]"
                >
                  Capacity
                </label>
                <input
                  id="edit-slot-capacity"
                  type="number"
                  min={Math.max(1, editingSlot.bookedCount)}
                  max={MAX_SERVICE_CAPACITY}
                  value={editCapacityInput}
                  onChange={(event) => setEditCapacityInput(event.target.value)}
                  className="tabular-nums min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="submit"
                disabled={isSavingEdit}
                className="inline-flex min-h-[38px] items-center rounded-[4px] bg-[var(--accent)] px-4 text-[14px] font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
              >
                {isSavingEdit ? "Saving..." : "Save slot"}
              </button>
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={() => setEditingSlot(null)}
                className="inline-flex min-h-[38px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3.5 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] disabled:opacity-60"
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
          <div className="space-y-1.5">
            <label
              htmlFor="schedule-filter-service"
              className="block text-[12px] font-medium text-[var(--ink-muted)]"
            >
              Filter by service
            </label>
            <select
              id="schedule-filter-service"
              value={serviceFilter}
              onChange={(event) => {
                setServiceFilter(event.target.value);
                setUnitFilter("");
                setPage(1);
              }}
              className="min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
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
              htmlFor="schedule-filter-unit"
              className="block text-[12px] font-medium text-[var(--ink-muted)]"
            >
              Filter by unit
            </label>
            <select
              id="schedule-filter-unit"
              value={effectiveUnitFilter}
              onChange={(event) => {
                setUnitFilter(event.target.value);
                setPage(1);
              }}
              className="min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            >
              <option value="">All units</option>
              {filterUnitOptions.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="schedule-filter-provider"
              className="block text-[12px] font-medium text-[var(--ink-muted)]"
            >
              Filter by provider
            </label>
            <select
              id="schedule-filter-provider"
              value={providerFilter}
              onChange={(event) => {
                setProviderFilter(event.target.value);
                setPage(1);
              }}
              className="min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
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
              htmlFor="schedule-filter-active"
              className="block text-[12px] font-medium text-[var(--ink-muted)]"
            >
              Status
            </label>
            <select
              id="schedule-filter-active"
              value={activeFilter}
              onChange={(event) => {
                setActiveFilter(event.target.value as ActiveStatusFilter);
                setPage(1);
              }}
              className="min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            >
              <option value="">All statuses</option>
              <option value="active">Active only</option>
              <option value="inactive">Inactive only</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="schedule-filter-from"
              className="block text-[12px] font-medium text-[var(--ink-muted)]"
            >
              From
            </label>
            <input
              id="schedule-filter-from"
              type="datetime-local"
              value={fromLocal}
              onChange={(event) => {
                setFromLocal(event.target.value);
                setPage(1);
              }}
              className="tabular-nums min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="schedule-filter-to"
              className="block text-[12px] font-medium text-[var(--ink-muted)]"
            >
              To
            </label>
            <input
              id="schedule-filter-to"
              type="datetime-local"
              value={toLocal}
              onChange={(event) => {
                setToLocal(event.target.value);
                setPage(1);
              }}
              className="tabular-nums min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            />
          </div>

          <div className="flex items-end">
            <button
              type="button"
              disabled={!hasFilters}
              onClick={resetFilters}
              className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>Reset filters</span>
            </button>
          </div>
        </div>

        {dateFilterError && (
          <p
            role="alert"
            className="mt-3 text-[13px] font-medium text-[var(--brick)]"
          >
            {dateFilterError}
          </p>
        )}
      </section>

      {loadError && <ApiErrorBanner error={loadError} />}
      {actionError && <ApiErrorBanner error={actionError} />}

      <section className="overflow-hidden rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] border-collapse text-left text-[14px]">
            <thead className="border-b border-[var(--border-rule)] bg-[var(--bg-ground)] text-[12px] font-medium text-[var(--ink-muted)]">
              <tr>
                <th className="px-4 py-3">Service</th>
                <th className="px-4 py-3">Time window</th>
                <th className="px-4 py-3">Booked / capacity</th>
                <th className="px-4 py-3">Availability</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-rule)]">
              {isLoading ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-6 text-[14px] text-[var(--ink-muted)]"
                  >
                    Loading schedule slots...
                  </td>
                </tr>
              ) : schedules.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-6 text-[14px] text-[var(--ink-muted)]"
                  >
                    No schedule slots match these filters.
                  </td>
                </tr>
              ) : (
                schedules.map((slot) => (
                  <tr
                    key={slot.id}
                    data-testid={`schedule-row-${slot.id}`}
                    className="hover:bg-[var(--bg-subtle)]/50"
                  >
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-[var(--ink-primary)]">
                        {slot.service.name}
                      </p>
                      <p className="mt-0.5 text-[12px] font-medium text-[var(--ink-primary)]">
                        {slot.serviceUnit.name}
                      </p>
                      <p className="mt-0.5 text-[12px] text-[var(--ink-muted)]">
                        {slot.service.provider.name}
                      </p>
                    </td>
                    <td className="tabular-nums px-4 py-3.5 text-[13px] text-[var(--ink-primary)]">
                      {formatTimeWindow(slot.startTime, slot.endTime)}
                    </td>
                    <td className="tabular-nums px-4 py-3.5 font-medium text-[var(--ink-primary)]">
                      {slot.bookedCount} / {slot.capacity}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={slot.availability} />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditSlot(slot)}
                          className="inline-flex min-h-[34px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                        >
                          Edit
                        </button>

                        <button
                          type="button"
                          disabled={togglingId === slot.id}
                          onClick={() => void handleToggleStatus(slot)}
                          className="inline-flex min-h-[34px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
                        >
                          {slot.isActive ? "Deactivate" : "Activate"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <PaginationControls
        page={meta.page}
        totalPages={Math.max(1, meta.totalPages)}
        totalItems={meta.total}
        itemLabel="slots"
        onPageChange={setPage}
      />
    </div>
  );
}
