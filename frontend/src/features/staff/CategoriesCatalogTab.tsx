import { RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { extractApiError } from "../../api/errors";
import type { ApiErrorInfo } from "../../api/errors";
import { ApiErrorBanner } from "../../components/ApiErrorBanner";
import { PaginationControls } from "../../components/PaginationControls";
import { StatusBadge } from "../../components/StatusBadge";
import { slugifyCategoryName } from "../../utils/formatters";
import {
  createCategory,
  listManageCategories,
  updateCategory,
  updateCategoryStatus,
} from "../catalog/catalogApi";
import type { Category, PaginationMeta } from "../catalog/catalogTypes";
import {
  createEmptyMeta,
  MAX_CATEGORY_NAME_LENGTH,
  parseActiveStatusFilter,
  STAFF_PAGE_SIZE,
} from "./catalogFormUtils";
import type {
  ActiveStatusFilter,
  CatalogEditorTarget,
} from "./catalogFormUtils";

interface CategoryEditorFormProps {
  editorMode: "create" | "edit";
  editingCategory: Category | null;
  onSuccess: (message: string, isCreate: boolean) => void;
  onCancel: () => void;
}

function CategoryEditorForm({
  editorMode,
  editingCategory,
  onSuccess,
  onCancel,
}: CategoryEditorFormProps) {
  const [name, setName] = useState(editingCategory?.name ?? "");
  const [isSaving, setIsSaving] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<ApiErrorInfo | null>(null);

  const slugPreview = slugifyCategoryName(name);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidationError(null);
    setApiError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setValidationError("Category name is required.");
      return;
    }
    if (trimmedName.length > MAX_CATEGORY_NAME_LENGTH) {
      setValidationError(
        `Category name must be ${MAX_CATEGORY_NAME_LENGTH} characters or less.`,
      );
      return;
    }
    if (!slugifyCategoryName(trimmedName)) {
      setValidationError(
        "Category name must include at least one letter or number.",
      );
      return;
    }

    setIsSaving(true);
    try {
      if (editorMode === "edit" && editingCategory) {
        await updateCategory(editingCategory.id, { name: trimmedName });
        onSuccess("Category saved.", false);
      } else {
        await createCategory({ name: trimmedName });
        onSuccess("Category created.", true);
      }
    } catch (error: unknown) {
      setApiError(extractApiError(error));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section
      data-testid="category-editor-panel"
      className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5 sm:p-6"
    >
      <h2 className="text-[19px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
        {editorMode === "create" ? "New category" : "Edit category"}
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
          <div className="space-y-1.5">
            <label
              htmlFor="cat-name"
              className="block text-[13px] font-medium text-[var(--ink-primary)]"
            >
              Category name
            </label>
            <input
              id="cat-name"
              type="text"
              maxLength={MAX_CATEGORY_NAME_LENGTH}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            />
          </div>

          <div className="space-y-1.5">
            <p className="text-[13px] font-medium text-[var(--ink-primary)]">
              URL slug
            </p>
            <div
              data-testid="category-slug-preview"
              className="tabular-nums flex min-h-[38px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] px-3 text-[14px] text-[var(--ink-muted)]"
            >
              {slugPreview || "enter-category-name"}
            </div>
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
                ? "Create category"
                : "Save category"}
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

interface CategoriesFetchState {
  key: string;
  items: Category[];
  meta: PaginationMeta;
  error: ApiErrorInfo | null;
}

interface CategoriesCatalogTabProps {
  editorTarget: CatalogEditorTarget;
  onOpenEdit: (categoryId: string) => void;
  onCloseEditor: () => void;
  onNotify: (message: string) => void;
}

/** Live Categories management tab for `StaffCatalogPage`. */
export function CategoriesCatalogTab({
  editorTarget,
  onOpenEdit,
  onCloseEditor,
  onNotify,
}: CategoriesCatalogTabProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<ActiveStatusFilter>("");
  const [page, setPage] = useState(1);
  const [reloadTick, setReloadTick] = useState(0);
  const [fetchState, setFetchState] = useState<CategoriesFetchState | null>(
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

    void listManageCategories({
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
  const categories = activeData?.items ?? [];
  const meta = activeData?.meta ?? createEmptyMeta();
  const loadError = activeData?.error ?? null;

  const hasFilters = Boolean(trimmedSearch || activeFilter);

  const resetFilters = () => {
    setSearchQuery("");
    setActiveFilter("");
    setPage(1);
  };

  const handleToggleStatus = async (category: Category) => {
    setActionError(null);
    setTogglingId(category.id);
    try {
      await updateCategoryStatus(category.id, {
        isActive: !category.isActive,
      });
      onNotify(
        category.isActive ? "Category deactivated." : "Category activated.",
      );
      setReloadTick((tick) => tick + 1);
    } catch (error: unknown) {
      setActionError(extractApiError(error));
    } finally {
      setTogglingId(null);
    }
  };

  const editingCategory =
    editorTarget?.mode === "edit"
      ? (categories.find((item) => item.id === editorTarget.id) ?? null)
      : null;

  return (
    <div className="space-y-6">
      {editorTarget &&
        (editorTarget.mode === "create" || editingCategory !== null) && (
          <CategoryEditorForm
            key={
              editorTarget.mode === "edit"
                ? `edit-${editorTarget.id}`
                : "create"
            }
            editorMode={editorTarget.mode}
            editingCategory={editingCategory}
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
              htmlFor="staff-categories-search"
              className="block text-[12px] font-medium text-[var(--ink-muted)]"
            >
              Search categories
            </label>
            <input
              id="staff-categories-search"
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
              htmlFor="staff-categories-active"
              className="block text-[12px] font-medium text-[var(--ink-muted)]"
            >
              Status
            </label>
            <select
              id="staff-categories-active"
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
          <table className="w-full min-w-[540px] border-collapse text-left text-[14px]">
            <thead className="border-b border-[var(--border-rule)] bg-[var(--bg-ground)] text-[12px] font-medium text-[var(--ink-muted)]">
              <tr>
                <th className="px-4 py-3">Category name</th>
                <th className="px-4 py-3">Slug</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-rule)]">
              {isLoading ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-6 text-[14px] text-[var(--ink-muted)]"
                  >
                    Loading categories...
                  </td>
                </tr>
              ) : categories.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-6 text-[14px] text-[var(--ink-muted)]"
                  >
                    No categories match these filters.
                  </td>
                </tr>
              ) : (
                categories.map((category) => (
                  <tr
                    key={category.id}
                    data-testid={`catalog-category-row-${category.id}`}
                    className="hover:bg-[var(--bg-subtle)]/50"
                  >
                    <td className="px-4 py-3.5 font-medium text-[var(--ink-primary)]">
                      {category.name}
                    </td>
                    <td className="tabular-nums px-4 py-3.5 text-[13px] text-[var(--ink-muted)]">
                      {category.slug}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge
                        status={category.isActive ? "ACTIVE" : "INACTIVE"}
                      />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          aria-label={`Edit ${category.name}`}
                          onClick={() => onOpenEdit(category.id)}
                          className="inline-flex min-h-[34px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={togglingId === category.id}
                          aria-label={`${category.isActive ? "Deactivate" : "Activate"} ${category.name}`}
                          onClick={() => void handleToggleStatus(category)}
                          className="inline-flex min-h-[34px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
                        >
                          {category.isActive ? "Deactivate" : "Activate"}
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
        itemLabel="categories"
        singularItemLabel="category"
        onPageChange={setPage}
      />
    </div>
  );
}
