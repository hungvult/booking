import { RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { extractApiError } from "../../api/errors";
import type { ApiErrorInfo } from "../../api/errors";
import { ApiErrorBanner } from "../../components/ApiErrorBanner";
import { PaginationControls } from "../../components/PaginationControls";
import { StatusBadge } from "../../components/StatusBadge";
import {
  createProvider,
  listManageProviders,
  updateProvider,
  updateProviderStatus,
} from "../catalog/catalogApi";
import type { PaginationMeta, Provider } from "../catalog/catalogTypes";
import {
  createEmptyMeta,
  MAX_PROVIDER_ADDRESS_LENGTH,
  MAX_PROVIDER_NAME_LENGTH,
  MAX_PROVIDER_PHONE_LENGTH,
  parseActiveStatusFilter,
  STAFF_PAGE_SIZE,
} from "./catalogFormUtils";
import type {
  ActiveStatusFilter,
  CatalogEditorTarget,
} from "./catalogFormUtils";

interface ProviderEditorFormProps {
  editorMode: "create" | "edit";
  editingProvider: Provider | null;
  onSuccess: (message: string, isCreate: boolean) => void;
  onCancel: () => void;
}

function ProviderEditorForm({
  editorMode,
  editingProvider,
  onSuccess,
  onCancel,
}: ProviderEditorFormProps) {
  const [name, setName] = useState(editingProvider?.name ?? "");
  const [address, setAddress] = useState(editingProvider?.address ?? "");
  const [phone, setPhone] = useState(editingProvider?.phone ?? "");
  const [isSaving, setIsSaving] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<ApiErrorInfo | null>(null);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidationError(null);
    setApiError(null);

    const trimmedName = name.trim();
    const trimmedAddress = address.trim();
    const trimmedPhone = phone.trim();

    if (!trimmedName) {
      setValidationError("Provider name is required.");
      return;
    }
    if (trimmedName.length > MAX_PROVIDER_NAME_LENGTH) {
      setValidationError(
        `Provider name must be ${MAX_PROVIDER_NAME_LENGTH} characters or less.`,
      );
      return;
    }
    if (trimmedAddress.length > MAX_PROVIDER_ADDRESS_LENGTH) {
      setValidationError(
        `Address must be ${MAX_PROVIDER_ADDRESS_LENGTH} characters or less.`,
      );
      return;
    }
    if (trimmedPhone.length > MAX_PROVIDER_PHONE_LENGTH) {
      setValidationError(
        `Phone must be ${MAX_PROVIDER_PHONE_LENGTH} characters or less.`,
      );
      return;
    }

    setIsSaving(true);
    try {
      if (editorMode === "edit" && editingProvider) {
        await updateProvider(editingProvider.id, {
          name: trimmedName,
          address: trimmedAddress || null,
          phone: trimmedPhone || null,
        });
        onSuccess("Provider saved.", false);
      } else {
        await createProvider({
          name: trimmedName,
          address: trimmedAddress || null,
          phone: trimmedPhone || null,
        });
        onSuccess("Provider created.", true);
      }
    } catch (error: unknown) {
      setApiError(extractApiError(error));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section
      data-testid="provider-editor-panel"
      className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5 sm:p-6"
    >
      <h2 className="text-[19px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
        {editorMode === "create" ? "New provider" : "Edit provider"}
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
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label
              htmlFor="prov-name"
              className="block text-[13px] font-medium text-[var(--ink-primary)]"
            >
              Provider name
            </label>
            <input
              id="prov-name"
              type="text"
              maxLength={MAX_PROVIDER_NAME_LENGTH}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="prov-address"
              className="block text-[13px] font-medium text-[var(--ink-primary)]"
            >
              Address
            </label>
            <input
              id="prov-address"
              type="text"
              maxLength={MAX_PROVIDER_ADDRESS_LENGTH}
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              placeholder="Optional"
              className="min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="prov-phone"
              className="block text-[13px] font-medium text-[var(--ink-primary)]"
            >
              Phone
            </label>
            <input
              id="prov-phone"
              type="text"
              maxLength={MAX_PROVIDER_PHONE_LENGTH}
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="Optional"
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
                ? "Create provider"
                : "Save provider"}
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

interface ProvidersFetchState {
  key: string;
  items: Provider[];
  meta: PaginationMeta;
  error: ApiErrorInfo | null;
}

interface ProvidersCatalogTabProps {
  editorTarget: CatalogEditorTarget;
  onOpenEdit: (providerId: string) => void;
  onCloseEditor: () => void;
  onNotify: (message: string) => void;
}

/** Live Providers management tab for `StaffCatalogPage`. */
export function ProvidersCatalogTab({
  editorTarget,
  onOpenEdit,
  onCloseEditor,
  onNotify,
}: ProvidersCatalogTabProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<ActiveStatusFilter>("");
  const [page, setPage] = useState(1);
  const [reloadTick, setReloadTick] = useState(0);
  const [fetchState, setFetchState] = useState<ProvidersFetchState | null>(
    null,
  );
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<ApiErrorInfo | null>(null);

  const trimmedSearch = searchQuery.trim();
  const isActiveParam = parseActiveStatusFilter(activeFilter);
  const queryKey = JSON.stringify({
    search: trimmedSearch,
    isActive: isActiveParam ?? null,
    page,
    reloadTick,
  });

  useEffect(() => {
    let cancelled = false;

    void listManageProviders({
      search: trimmedSearch || undefined,
      isActive: isActiveParam,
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
  }, [isActiveParam, page, queryKey, trimmedSearch]);

  const isLoading = fetchState?.key !== queryKey;
  const activeData = fetchState?.key === queryKey ? fetchState : null;
  const providers = activeData?.items ?? [];
  const meta = activeData?.meta ?? createEmptyMeta();
  const loadError = activeData?.error ?? null;

  const hasFilters = Boolean(trimmedSearch || activeFilter);

  const resetFilters = () => {
    setSearchQuery("");
    setActiveFilter("");
    setPage(1);
  };

  const handleToggleStatus = async (provider: Provider) => {
    setActionError(null);
    setTogglingId(provider.id);
    try {
      await updateProviderStatus(provider.id, {
        isActive: !provider.isActive,
      });
      onNotify(
        provider.isActive ? "Provider deactivated." : "Provider activated.",
      );
      setReloadTick((tick) => tick + 1);
    } catch (error: unknown) {
      setActionError(extractApiError(error));
    } finally {
      setTogglingId(null);
    }
  };

  const editingProvider =
    editorTarget?.mode === "edit"
      ? (providers.find((item) => item.id === editorTarget.id) ?? null)
      : null;

  return (
    <div className="space-y-6">
      {editorTarget &&
        (editorTarget.mode === "create" || editingProvider !== null) && (
          <ProviderEditorForm
            key={
              editorTarget.mode === "edit"
                ? `edit-${editorTarget.id}`
                : "create"
            }
            editorMode={editorTarget.mode}
            editingProvider={editingProvider}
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
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5 sm:col-span-2">
            <label
              htmlFor="staff-providers-search"
              className="block text-[12px] font-medium text-[var(--ink-muted)]"
            >
              Search providers
            </label>
            <input
              id="staff-providers-search"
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
              htmlFor="staff-providers-active"
              className="block text-[12px] font-medium text-[var(--ink-muted)]"
            >
              Status
            </label>
            <select
              id="staff-providers-active"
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
          <table className="w-full min-w-[640px] border-collapse text-left text-[14px]">
            <thead className="border-b border-[var(--border-rule)] bg-[var(--bg-ground)] text-[12px] font-medium text-[var(--ink-muted)]">
              <tr>
                <th className="px-4 py-3">Provider name</th>
                <th className="px-4 py-3">Address</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Status</th>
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
                    Loading providers...
                  </td>
                </tr>
              ) : providers.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-6 text-[14px] text-[var(--ink-muted)]"
                  >
                    No providers match these filters.
                  </td>
                </tr>
              ) : (
                providers.map((provider) => (
                  <tr
                    key={provider.id}
                    data-testid={`catalog-provider-row-${provider.id}`}
                    className="hover:bg-[var(--bg-subtle)]/50"
                  >
                    <td className="px-4 py-3.5 font-medium text-[var(--ink-primary)]">
                      {provider.name}
                    </td>
                    <td className="px-4 py-3.5 text-[13px] text-[var(--ink-muted)]">
                      {provider.address ?? "Not listed"}
                    </td>
                    <td className="tabular-nums px-4 py-3.5 text-[13px] text-[var(--ink-muted)]">
                      {provider.phone ?? "Not listed"}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge
                        status={provider.isActive ? "ACTIVE" : "INACTIVE"}
                      />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          aria-label={`Edit ${provider.name}`}
                          onClick={() => onOpenEdit(provider.id)}
                          className="inline-flex min-h-[34px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={togglingId === provider.id}
                          aria-label={`${provider.isActive ? "Deactivate" : "Activate"} ${provider.name}`}
                          onClick={() => void handleToggleStatus(provider)}
                          className="inline-flex min-h-[34px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
                        >
                          {provider.isActive ? "Deactivate" : "Activate"}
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
        itemLabel="providers"
        onPageChange={setPage}
      />
    </div>
  );
}
