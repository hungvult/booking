import { Lock, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { extractApiError } from "../../api/errors";
import type { ApiErrorInfo } from "../../api/errors";
import { ApiErrorBanner } from "../../components/ApiErrorBanner";
import { InfoTip } from "../../components/InfoTip";
import { PaginationControls } from "../../components/PaginationControls";
import { StatusBadge } from "../../components/StatusBadge";
import { formatBookingModeLabel, formatVnd } from "../../utils/formatters";
import {
  createService,
  listManageCategories,
  listManageProviders,
  listManageServices,
  listPublicProviders,
  updateService,
  updateServiceStatus,
} from "../catalog/catalogApi";
import { BOOKING_MODES } from "../catalog/catalogTypes";
import type {
  BookingMode,
  Category,
  PaginationMeta,
  Provider,
  ServiceSummary,
} from "../catalog/catalogTypes";
import {
  createEmptyMeta,
  MAX_SERVICE_CAPACITY,
  MAX_SERVICE_DESCRIPTION_LENGTH,
  MAX_SERVICE_DURATION_MINUTES,
  MAX_SERVICE_NAME_LENGTH,
  MAX_SERVICE_PRICE_VND,
  parseActiveStatusFilter,
  STAFF_PAGE_SIZE,
} from "./catalogFormUtils";
import type {
  ActiveStatusFilter,
  CatalogEditorTarget,
} from "./catalogFormUtils";

interface ServiceEditorFormProps {
  editorMode: "create" | "edit";
  editingService: ServiceSummary | null;
  categories: readonly Category[];
  providers: readonly Provider[];
  onSuccess: (message: string, isCreate: boolean) => void;
  onCancel: () => void;
}

function ServiceEditorForm({
  editorMode,
  editingService,
  categories,
  providers,
  onSuccess,
  onCancel,
}: ServiceEditorFormProps) {
  const defaultProviderId =
    providers.find((item) => item.isActive)?.id ?? providers[0]?.id ?? "";
  const defaultCategoryId =
    categories.find((item) => item.isActive)?.id ?? categories[0]?.id ?? "";

  const [providerId, setProviderId] = useState(
    editingService?.providerId ?? defaultProviderId,
  );
  const [categoryId, setCategoryId] = useState(
    editingService?.categoryId ?? defaultCategoryId,
  );
  const [name, setName] = useState(editingService?.name ?? "");
  const [description, setDescription] = useState(
    editingService?.description ?? "",
  );
  const [durationInput, setDurationInput] = useState(
    editingService ? String(editingService.durationMinutes) : "60",
  );
  const [priceInput, setPriceInput] = useState(
    editingService ? String(editingService.price) : "150000",
  );
  const [capacityInput, setCapacityInput] = useState(
    editingService ? String(editingService.capacity) : "8",
  );
  const [bookingMode, setBookingMode] = useState<BookingMode>(
    editingService?.bookingMode ?? "SHARED_ONLY",
  );
  const [isSaving, setIsSaving] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<ApiErrorInfo | null>(null);

  const effectiveProviderId = providerId || defaultProviderId;
  const effectiveCategoryId = categoryId || defaultCategoryId;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidationError(null);
    setApiError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setValidationError("Service name is required.");
      return;
    }
    if (trimmedName.length > MAX_SERVICE_NAME_LENGTH) {
      setValidationError(
        `Service name must be ${MAX_SERVICE_NAME_LENGTH} characters or less.`,
      );
      return;
    }

    const trimmedDescription = description.trim();
    if (trimmedDescription.length > MAX_SERVICE_DESCRIPTION_LENGTH) {
      setValidationError(
        `Description must be ${MAX_SERVICE_DESCRIPTION_LENGTH} characters or less.`,
      );
      return;
    }

    const durationMinutes = durationInput.trim()
      ? Number(durationInput.trim())
      : Number.NaN;
    if (
      !Number.isSafeInteger(durationMinutes) ||
      durationMinutes < 1 ||
      durationMinutes > MAX_SERVICE_DURATION_MINUTES
    ) {
      setValidationError(
        `Duration must be a whole number from 1 to ${MAX_SERVICE_DURATION_MINUTES.toLocaleString("en-US")} minutes.`,
      );
      return;
    }

    const price = priceInput.trim() ? Number(priceInput.trim()) : Number.NaN;
    if (
      !Number.isSafeInteger(price) ||
      price < 0 ||
      price > MAX_SERVICE_PRICE_VND
    ) {
      setValidationError(
        `Price must be a whole number from 0 to ${MAX_SERVICE_PRICE_VND.toLocaleString("en-US")} VND.`,
      );
      return;
    }

    const capacity = capacityInput.trim()
      ? Number(capacityInput.trim())
      : Number.NaN;
    if (
      !Number.isSafeInteger(capacity) ||
      capacity < 1 ||
      capacity > MAX_SERVICE_CAPACITY
    ) {
      setValidationError(
        `Capacity must be a whole number from 1 to ${MAX_SERVICE_CAPACITY.toLocaleString("en-US")} seats.`,
      );
      return;
    }

    if (editorMode === "create" && !effectiveProviderId) {
      setValidationError("Select a provider.");
      return;
    }
    if (!effectiveCategoryId) {
      setValidationError("Select a category.");
      return;
    }

    setIsSaving(true);
    try {
      if (editorMode === "edit" && editingService) {
        await updateService(editingService.id, {
          categoryId: effectiveCategoryId,
          name: trimmedName,
          description: trimmedDescription || null,
          durationMinutes,
          price,
          capacity,
          bookingMode,
        });
        onSuccess("Service saved.", false);
      } else {
        await createService({
          providerId: effectiveProviderId,
          categoryId: effectiveCategoryId,
          name: trimmedName,
          description: trimmedDescription || null,
          durationMinutes,
          price,
          capacity,
          bookingMode,
        });
        onSuccess("Service created.", true);
      }
    } catch (error: unknown) {
      setApiError(extractApiError(error));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section
      data-testid="service-editor-panel"
      className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5 sm:p-6"
    >
      <h2 className="text-[19px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
        {editorMode === "create"
          ? "New service"
          : `Edit service: ${editingService?.name ?? ""}`}
      </h2>

      {validationError && (
        <div
          role="alert"
          className="mt-3 rounded-[4px] border border-[var(--brick-border)] bg-[var(--brick-soft)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--brick)]"
        >
          {validationError}
        </div>
      )}

      {apiError && <ApiErrorBanner error={apiError} className="mt-3" />}

      <form
        noValidate
        onSubmit={(e) => void handleSubmit(e)}
        className="mt-4 space-y-4"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {editorMode === "create" ? (
            <div className="space-y-1.5">
              <label
                htmlFor="svc-provider"
                className="block text-[13px] font-medium text-[var(--ink-primary)]"
              >
                Provider
              </label>
              <select
                id="svc-provider"
                value={effectiveProviderId}
                onChange={(event) => setProviderId(event.target.value)}
                className="min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
              >
                {providers.length === 0 ? (
                  <option value="">No providers available</option>
                ) : (
                  providers.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.name}
                    </option>
                  ))
                )}
              </select>
            </div>
          ) : (
            <div className="rounded-[4px] border border-[var(--ochre-border)] bg-[var(--ochre-soft)] p-3 text-[13px]">
              <p className="inline-flex items-center gap-1.5 font-semibold text-[var(--ochre)]">
                <Lock size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>{editingService?.provider.name}</span>
              </p>
              <p className="mt-1 text-[var(--ink-muted)]">
                Provider cannot change after creation.
              </p>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="svc-category"
              className="block text-[13px] font-medium text-[var(--ink-primary)]"
            >
              Category
            </label>
            <select
              id="svc-category"
              value={effectiveCategoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              className="min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            >
              {categories.length === 0 ? (
                <option value="">No categories available</option>
              ) : (
                categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="svc-name"
              className="block text-[13px] font-medium text-[var(--ink-primary)]"
            >
              Service name
            </label>
            <input
              id="svc-name"
              type="text"
              maxLength={MAX_SERVICE_NAME_LENGTH}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <label
                htmlFor="svc-booking-mode"
                className="block text-[13px] font-medium text-[var(--ink-primary)]"
              >
                Booking mode
              </label>
              <InfoTip label="Booking modes">
                <p>
                  Shared only: guests reserve individual seats. Exclusive only:
                  reserves the full slot at a flat price. Shared or exclusive:
                  supports both.
                </p>
              </InfoTip>
            </div>
            <select
              id="svc-booking-mode"
              value={bookingMode}
              onChange={(event) =>
                setBookingMode(event.target.value as BookingMode)
              }
              className="min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            >
              {BOOKING_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {formatBookingModeLabel(mode)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="svc-description"
            className="block text-[13px] font-medium text-[var(--ink-primary)]"
          >
            Description
          </label>
          <textarea
            id="svc-description"
            rows={2}
            maxLength={MAX_SERVICE_DESCRIPTION_LENGTH}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Optional"
            className="w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 py-2 text-[14px] text-[var(--ink-primary)]"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label
              htmlFor="svc-duration"
              className="block text-[13px] font-medium text-[var(--ink-primary)]"
            >
              Duration (minutes)
            </label>
            <input
              id="svc-duration"
              type="number"
              min={1}
              max={MAX_SERVICE_DURATION_MINUTES}
              value={durationInput}
              onChange={(event) => setDurationInput(event.target.value)}
              className="tabular-nums min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="svc-price"
              className="block text-[13px] font-medium text-[var(--ink-primary)]"
            >
              Price (VND)
            </label>
            <input
              id="svc-price"
              type="number"
              min={0}
              max={MAX_SERVICE_PRICE_VND}
              step={1000}
              value={priceInput}
              onChange={(event) => setPriceInput(event.target.value)}
              className="tabular-nums min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="svc-capacity"
              className="block text-[13px] font-medium text-[var(--ink-primary)]"
            >
              Default capacity
            </label>
            <input
              id="svc-capacity"
              type="number"
              min={1}
              max={MAX_SERVICE_CAPACITY}
              value={capacityInput}
              onChange={(event) => setCapacityInput(event.target.value)}
              className="tabular-nums min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex min-h-[38px] items-center rounded-[4px] bg-[var(--accent)] px-4 text-[14px] font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            {isSaving
              ? "Saving..."
              : editorMode === "create"
                ? "Create service"
                : "Save service"}
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={onCancel}
            className="inline-flex min-h-[38px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3.5 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] disabled:opacity-60"
          >
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}

interface ServicesFetchState {
  key: string;
  items: ServiceSummary[];
  meta: PaginationMeta;
  error: ApiErrorInfo | null;
}

interface ServicesCatalogTabProps {
  canManageProviders: boolean;
  canManageSchedules: boolean;
  editorTarget: CatalogEditorTarget;
  onOpenEdit: (serviceId: string) => void;
  onCloseEditor: () => void;
  onNotify: (message: string) => void;
}

/** Live Services management tab for `StaffCatalogPage`. */
export function ServicesCatalogTab({
  canManageProviders,
  canManageSchedules,
  editorTarget,
  onOpenEdit,
  onCloseEditor,
  onNotify,
}: ServicesCatalogTabProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<ActiveStatusFilter>("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [providerFilter, setProviderFilter] = useState("");
  const [modeFilter, setModeFilter] = useState<"" | BookingMode>("");
  const [page, setPage] = useState(1);
  const [reloadTick, setReloadTick] = useState(0);

  const [categories, setCategories] = useState<Category[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [fetchState, setFetchState] = useState<ServicesFetchState | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<ApiErrorInfo | null>(null);

  useEffect(() => {
    let cancelled = false;

    const loadProviders = canManageProviders
      ? listManageProviders({ limit: 50 })
      : listPublicProviders({ limit: 50 });

    void Promise.allSettled([
      listManageCategories({ limit: 50 }),
      loadProviders,
    ]).then(([catResult, provResult]) => {
      if (cancelled) return;
      if (catResult.status === "fulfilled") {
        setCategories(catResult.value.data);
      }
      if (provResult.status === "fulfilled") {
        setProviders(provResult.value.data);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [canManageProviders, reloadTick]);

  const trimmedSearch = searchQuery.trim();
  const isActiveParam = parseActiveStatusFilter(activeFilter);
  const queryKey = JSON.stringify({
    search: trimmedSearch,
    isActive: isActiveParam ?? null,
    categoryId: categoryFilter,
    providerId: providerFilter,
    bookingMode: modeFilter,
    page,
    reloadTick,
  });

  useEffect(() => {
    let cancelled = false;

    void listManageServices({
      search: trimmedSearch || undefined,
      isActive: isActiveParam,
      categoryId: categoryFilter || undefined,
      providerId: providerFilter || undefined,
      bookingMode: modeFilter || undefined,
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
    categoryFilter,
    isActiveParam,
    modeFilter,
    page,
    providerFilter,
    queryKey,
    trimmedSearch,
  ]);

  const isLoading = fetchState?.key !== queryKey;
  const activeData = fetchState?.key === queryKey ? fetchState : null;
  const services = activeData?.items ?? [];
  const meta = activeData?.meta ?? createEmptyMeta();
  const loadError = activeData?.error ?? null;

  const hasFilters = Boolean(
    trimmedSearch ||
    activeFilter ||
    categoryFilter ||
    providerFilter ||
    modeFilter,
  );

  const resetFilters = () => {
    setSearchQuery("");
    setActiveFilter("");
    setCategoryFilter("");
    setProviderFilter("");
    setModeFilter("");
    setPage(1);
  };

  const handleToggleStatus = async (service: ServiceSummary) => {
    setActionError(null);
    setTogglingId(service.id);
    try {
      await updateServiceStatus(service.id, { isActive: !service.isActive });
      onNotify(
        service.isActive ? "Service deactivated." : "Service activated.",
      );
      setReloadTick((tick) => tick + 1);
    } catch (error: unknown) {
      setActionError(extractApiError(error));
    } finally {
      setTogglingId(null);
    }
  };

  const editingService =
    editorTarget?.mode === "edit"
      ? (services.find((item) => item.id === editorTarget.id) ?? null)
      : null;

  return (
    <div className="space-y-6">
      {editorTarget &&
        (editorTarget.mode === "create" || editingService !== null) && (
          <ServiceEditorForm
            key={
              editorTarget.mode === "edit"
                ? `edit-${editorTarget.id}`
                : "create"
            }
            editorMode={editorTarget.mode}
            editingService={editingService}
            categories={categories}
            providers={providers}
            onSuccess={(message, isCreate) => {
              onNotify(message);
              if (isCreate) {
                setPage(1);
              }
              setReloadTick((tick) => tick + 1);
              onCloseEditor();
            }}
            onCancel={onCloseEditor}
          />
        )}

      <section className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
          <div className="space-y-1.5 sm:col-span-2">
            <label
              htmlFor="staff-catalog-search"
              className="block text-[12px] font-medium text-[var(--ink-muted)]"
            >
              Search services
            </label>
            <input
              id="staff-catalog-search"
              type="search"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setPage(1);
              }}
              placeholder="Search by name"
              className="min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="staff-catalog-active"
              className="block text-[12px] font-medium text-[var(--ink-muted)]"
            >
              Status
            </label>
            <select
              id="staff-catalog-active"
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
              htmlFor="staff-catalog-category"
              className="block text-[12px] font-medium text-[var(--ink-muted)]"
            >
              Category
            </label>
            <select
              id="staff-catalog-category"
              value={categoryFilter}
              onChange={(event) => {
                setCategoryFilter(event.target.value);
                setPage(1);
              }}
              className="min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            >
              <option value="">All categories</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="staff-catalog-provider"
              className="block text-[12px] font-medium text-[var(--ink-muted)]"
            >
              Provider
            </label>
            <select
              id="staff-catalog-provider"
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
              htmlFor="staff-catalog-mode"
              className="block text-[12px] font-medium text-[var(--ink-muted)]"
            >
              Booking mode
            </label>
            <select
              id="staff-catalog-mode"
              value={modeFilter}
              onChange={(event) => {
                setModeFilter(event.target.value as "" | BookingMode);
                setPage(1);
              }}
              className="min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            >
              <option value="">All modes</option>
              {BOOKING_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {formatBookingModeLabel(mode)}
                </option>
              ))}
            </select>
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
      </section>

      {loadError && <ApiErrorBanner error={loadError} />}
      {actionError && <ApiErrorBanner error={actionError} />}

      <section className="overflow-hidden rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-[14px]">
            <thead className="border-b border-[var(--border-rule)] bg-[var(--bg-ground)] text-[12px] font-medium text-[var(--ink-muted)]">
              <tr>
                <th className="px-4 py-3">Service</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Provider</th>
                <th className="px-4 py-3">Duration</th>
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Capacity</th>
                <th className="px-4 py-3">Mode</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-rule)]">
              {isLoading ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-4 py-6 text-[14px] text-[var(--ink-muted)]"
                  >
                    Loading services...
                  </td>
                </tr>
              ) : services.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-4 py-6 text-[14px] text-[var(--ink-muted)]"
                  >
                    No services match these filters.
                  </td>
                </tr>
              ) : (
                services.map((service) => (
                  <tr
                    key={service.id}
                    data-testid={`catalog-service-row-${service.id}`}
                    className="align-top hover:bg-[var(--bg-subtle)]/50"
                  >
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-[var(--ink-primary)]">
                        {service.name}
                      </p>
                      {service.description && (
                        <p className="mt-0.5 max-w-[30ch] text-[12px] text-[var(--ink-muted)]">
                          {service.description}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-[13px] text-[var(--ink-primary)]">
                      {service.category.name}
                    </td>
                    <td className="px-4 py-3.5 text-[13px] text-[var(--ink-primary)]">
                      {service.provider.name}
                    </td>
                    <td className="tabular-nums px-4 py-3.5 text-[13px] text-[var(--ink-primary)]">
                      {service.durationMinutes} min
                    </td>
                    <td className="tabular-nums px-4 py-3.5 font-semibold text-[var(--ink-primary)]">
                      {formatVnd(service.price)}
                    </td>
                    <td className="tabular-nums px-4 py-3.5 text-[13px] text-[var(--ink-primary)]">
                      {service.capacity} seats
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={service.bookingMode} />
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge
                        status={service.isActive ? "ACTIVE" : "INACTIVE"}
                      />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          aria-label={`Edit ${service.name}`}
                          onClick={() => onOpenEdit(service.id)}
                          className="inline-flex min-h-[34px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                        >
                          Edit
                        </button>

                        <button
                          type="button"
                          disabled={togglingId === service.id}
                          aria-label={`${service.isActive ? "Deactivate" : "Activate"} ${service.name}`}
                          onClick={() => void handleToggleStatus(service)}
                          className="inline-flex min-h-[34px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
                        >
                          {service.isActive ? "Deactivate" : "Activate"}
                        </button>

                        {canManageSchedules && (
                          <Link
                            to={`/staff/schedules?serviceId=${encodeURIComponent(service.id)}`}
                            className="inline-flex min-h-[34px] items-center rounded-[4px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 text-[13px] font-medium text-[var(--accent)] hover:opacity-90"
                          >
                            Schedules
                          </Link>
                        )}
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
        itemLabel="services"
        onPageChange={setPage}
      />
    </div>
  );
}
