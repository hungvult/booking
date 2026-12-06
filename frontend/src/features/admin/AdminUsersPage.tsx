import { RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { extractApiError } from "../../api/errors";
import type { ApiErrorInfo } from "../../api/errors";
import { useAppSelector } from "../../app/hooks";
import { ApiErrorBanner } from "../../components/ApiErrorBanner";
import { InfoTip } from "../../components/InfoTip";
import { PaginationControls } from "../../components/PaginationControls";
import { StatusBadge } from "../../components/StatusBadge";
import { formatDateTime, formatRoleLabel } from "../../utils/formatters";
import { selectCurrentUser } from "../auth/authSlice";
import { AUTH_ROLES } from "../auth/authTypes";
import type { AuthRole } from "../auth/authTypes";
import type { PaginationMeta } from "../catalog/catalogTypes";
import { listUsers, updateUserRole, updateUserStatus } from "./usersApi";
import type { UserAccount, UserSummary } from "./usersApi";

const PAGE_SIZE_OPTIONS = [10, 20, 50] as const;

interface UsersFetchState {
  key: string;
  filterKey: string;
  items: UserSummary[];
  meta: PaginationMeta;
  error: ApiErrorInfo | null;
}

function createEmptyUsersMeta(limit = 10): PaginationMeta {
  return {
    total: 0,
    page: 1,
    limit,
    totalPages: 1,
  };
}

function mergeUpdatedAccount(
  items: UserSummary[],
  updated: UserAccount,
): UserSummary[] {
  const updatedAt = new Date().toISOString();
  return items.map((item) =>
    item.id === updated.id
      ? {
          ...item,
          id: updated.id,
          email: updated.email,
          fullName: updated.fullName,
          role: updated.role,
          isActive: updated.isActive,
          createdAt: item.createdAt,
          updatedAt,
        }
      : item,
  );
}

/** Admin user governance console for filtering accounts, updating roles, and toggling active status. */
export function AdminUsersPage() {
  const currentUser = useAppSelector(selectCurrentUser);

  const [roleFilter, setRoleFilter] = useState<"" | AuthRole>("");
  const [statusFilter, setStatusFilter] = useState<"" | "true" | "false">("");
  const [pageSize, setPageSize] = useState<number>(10);
  const [page, setPage] = useState<number>(1);
  const [reloadTick, setReloadTick] = useState<number>(0);

  const [fetchState, setFetchState] = useState<UsersFetchState | null>(null);
  const [isRetrying, setIsRetrying] = useState<boolean>(false);

  const [roleDrafts, setRoleDrafts] = useState<Record<string, AuthRole>>({});
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<"role" | "status" | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<ApiErrorInfo | null>(null);

  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const filterKey = JSON.stringify({
    role: roleFilter || null,
    isActive: statusFilter || null,
    page,
    limit: pageSize,
  });
  const queryKey = JSON.stringify({ filterKey, reloadTick });

  useEffect(() => {
    let cancelled = false;

    void listUsers({
      role: roleFilter || undefined,
      isActive: statusFilter === "" ? undefined : statusFilter === "true",
      page,
      limit: pageSize,
    })
      .then((response) => {
        if (cancelled) {
          return;
        }
        setFetchState({
          key: queryKey,
          filterKey,
          items: response.data,
          meta: response.meta,
          error: null,
        });
        setIsRetrying(false);
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        setFetchState({
          key: queryKey,
          filterKey,
          items: [],
          meta: createEmptyUsersMeta(pageSize),
          error: extractApiError(error),
        });
        setIsRetrying(false);
      });

    return () => {
      cancelled = true;
    };
  }, [filterKey, page, pageSize, queryKey, roleFilter, statusFilter]);

  const isLoading =
    fetchState === null || fetchState.filterKey !== filterKey || isRetrying;
  const activeData =
    !isLoading && fetchState?.filterKey === filterKey ? fetchState : null;
  const users = activeData?.items ?? [];
  const meta = activeData?.meta ?? createEmptyUsersMeta(pageSize);
  const loadError = activeData?.error ?? null;

  const hasActiveFilters = Boolean(roleFilter || statusFilter);
  const isAnyMutationBusy = busyUserId !== null;

  const clearDraftRole = (userId: string) => {
    setRoleDrafts((prev) => {
      if (!(userId in prev)) {
        return prev;
      }
      const next = { ...prev };
      delete next[userId];
      return next;
    });
  };

  const resetFilters = () => {
    setRoleFilter("");
    setStatusFilter("");
    setPageSize(10);
    setPage(1);
    setRoleDrafts({});
    setActionError(null);
    setActionNotice(null);
  };

  const handleSaveRole = async (user: UserSummary) => {
    const targetRole = roleDrafts[user.id] ?? user.role;
    if (isAnyMutationBusy || targetRole === user.role) {
      return;
    }

    setBusyUserId(user.id);
    setBusyAction("role");
    setActionError(null);
    setActionNotice(null);

    try {
      const updated = await updateUserRole(user.id, targetRole);
      if (!isMountedRef.current) {
        return;
      }
      setFetchState((prev) =>
        prev
          ? {
              ...prev,
              items: mergeUpdatedAccount(prev.items, updated),
            }
          : prev,
      );
      clearDraftRole(user.id);
      setActionNotice("Role updated.");
      setReloadTick((tick) => tick + 1);
    } catch (error: unknown) {
      if (!isMountedRef.current) {
        return;
      }
      const normalized = extractApiError(error);
      setActionError(normalized);
      clearDraftRole(user.id);
      if (normalized.statusCode === 409 || normalized.statusCode === 404) {
        setReloadTick((tick) => tick + 1);
      }
    } finally {
      if (isMountedRef.current) {
        setBusyUserId(null);
        setBusyAction(null);
      }
    }
  };

  const handleToggleStatus = async (user: UserSummary) => {
    const isSelf =
      currentUser !== null &&
      user.id.toLowerCase() === currentUser.id.toLowerCase();
    const nextIsActive = !user.isActive;
    if (isAnyMutationBusy || (isSelf && !nextIsActive)) {
      return;
    }

    setBusyUserId(user.id);
    setBusyAction("status");
    setActionError(null);
    setActionNotice(null);

    try {
      const updated = await updateUserStatus(user.id, nextIsActive);
      if (!isMountedRef.current) {
        return;
      }
      setFetchState((prev) =>
        prev
          ? {
              ...prev,
              items: mergeUpdatedAccount(prev.items, updated),
            }
          : prev,
      );
      setActionNotice(
        updated.isActive
          ? "User account activated."
          : "User account deactivated.",
      );
      setReloadTick((tick) => tick + 1);
    } catch (error: unknown) {
      if (!isMountedRef.current) {
        return;
      }
      const normalized = extractApiError(error);
      setActionError(normalized);
      if (normalized.statusCode === 409 || normalized.statusCode === 404) {
        setReloadTick((tick) => tick + 1);
      }
    } finally {
      if (isMountedRef.current) {
        setBusyUserId(null);
        setBusyAction(null);
      }
    }
  };

  return (
    <div className="space-y-6 text-left">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-[26px] leading-[1.2] font-semibold tracking-[-0.02em] text-[var(--ink-primary)]">
            User accounts
          </h1>
          <InfoTip label="Role and access summary">
            Deactivating an account immediately signs them out. At least one
            active admin is always kept.
          </InfoTip>
        </div>
        <p className="max-w-[60ch] text-[15px] text-[var(--ink-muted)]">
          Update team roles and manage active account access.
        </p>
      </div>

      <section
        aria-label="User filters"
        className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-4 sm:p-5"
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
          <div className="space-y-1.5">
            <label
              htmlFor="admin-users-role"
              className="block text-[13px] font-medium text-[var(--ink-primary)]"
            >
              Role
            </label>
            <select
              id="admin-users-role"
              value={roleFilter}
              onChange={(event) => {
                setRoleFilter(event.target.value as "" | AuthRole);
                setRoleDrafts({});
                setPage(1);
              }}
              className="h-10 w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            >
              <option value="">All roles</option>
              {AUTH_ROLES.map((role) => (
                <option key={role} value={role}>
                  {formatRoleLabel(role)}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="admin-users-status"
              className="block text-[13px] font-medium text-[var(--ink-primary)]"
            >
              Status
            </label>
            <select
              id="admin-users-status"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as "" | "true" | "false");
                setRoleDrafts({});
                setPage(1);
              }}
              className="h-10 w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)]"
            >
              <option value="">All statuses</option>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="admin-users-page-size"
              className="block text-[13px] font-medium text-[var(--ink-primary)]"
            >
              Per page
            </label>
            <select
              id="admin-users-page-size"
              value={pageSize}
              onChange={(event) => {
                setPageSize(Number(event.target.value));
                setRoleDrafts({});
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

      {isLoading ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-6 text-[14px] text-[var(--ink-muted)]"
        >
          Loading user accounts...
        </div>
      ) : loadError ? (
        <div className="space-y-3">
          <ApiErrorBanner error={loadError} />
          <button
            type="button"
            onClick={() => {
              setIsRetrying(true);
              setReloadTick((tick) => tick + 1);
            }}
            className="inline-flex min-h-[38px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-4 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {users.length === 0 ? (
            <div className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-6 text-center sm:p-8">
              <p className="text-[15px] font-medium text-[var(--ink-primary)]">
                {hasActiveFilters
                  ? "No user accounts match these filters."
                  : "No user accounts found."}
              </p>
              <p className="mt-1 text-[14px] text-[var(--ink-muted)]">
                {hasActiveFilters
                  ? "Clear active filters to view all user accounts."
                  : "Registered accounts will appear here."}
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
            <section className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)]">
              <div className="overflow-x-auto">
                <table
                  aria-label="User accounts"
                  className="w-full border-collapse text-left text-[14px]"
                >
                  <thead>
                    <tr className="border-b border-[var(--border-rule)] bg-[var(--bg-ground)] text-[12px] font-medium text-[var(--ink-muted)]">
                      <th className="px-5 py-3">Account</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-5 py-3 text-right">Access</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((user) => {
                      const isSelf =
                        currentUser !== null &&
                        user.id.toLowerCase() === currentUser.id.toLowerCase();
                      const draftRole = roleDrafts[user.id] ?? user.role;
                      const isRowBusy = busyUserId === user.id;
                      const isRoleUnchanged = draftRole === user.role;
                      const isSelfDeactivateBlocked = isSelf && user.isActive;

                      return (
                        <tr
                          key={user.id}
                          data-testid={`user-row-${user.id}`}
                          className="border-b border-[var(--border-rule)] align-top last:border-b-0"
                        >
                          <td className="px-5 py-4">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-[var(--ink-primary)]">
                                  {user.fullName}
                                </span>
                                {isSelf && (
                                  <span className="inline-flex items-center rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent)]">
                                    You
                                  </span>
                                )}
                              </div>
                              <p className="break-all text-[13px] text-[var(--ink-muted)]">
                                {user.email}
                              </p>
                              <details className="pt-1 text-[12px] text-[var(--ink-muted)]">
                                <summary className="cursor-pointer select-none font-medium text-[var(--ink-primary)] hover:text-[var(--accent)]">
                                  Account details
                                </summary>
                                <dl className="mt-2 grid gap-2 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] p-2.5 sm:grid-cols-3">
                                  <div className="min-w-0">
                                    <dt className="text-[11px] text-[var(--ink-muted)]">
                                      User ID
                                    </dt>
                                    <dd className="tabular-nums truncate font-medium text-[var(--ink-primary)]">
                                      {user.id}
                                    </dd>
                                  </div>
                                  <div>
                                    <dt className="text-[11px] text-[var(--ink-muted)]">
                                      Created
                                    </dt>
                                    <dd className="tabular-nums font-medium text-[var(--ink-primary)]">
                                      {formatDateTime(user.createdAt)}
                                    </dd>
                                  </div>
                                  <div>
                                    <dt className="text-[11px] text-[var(--ink-muted)]">
                                      Updated
                                    </dt>
                                    <dd className="tabular-nums font-medium text-[var(--ink-primary)]">
                                      {formatDateTime(user.updatedAt)}
                                    </dd>
                                  </div>
                                </dl>
                              </details>
                            </div>
                          </td>

                          <td className="px-4 py-4">
                            <StatusBadge
                              status={user.isActive ? "ACTIVE" : "INACTIVE"}
                            />
                          </td>

                          <td className="px-4 py-4">
                            <div className="flex flex-wrap items-center gap-2">
                              <select
                                aria-label={`Role for ${user.fullName}`}
                                value={draftRole}
                                disabled={isAnyMutationBusy}
                                onChange={(event) => {
                                  const nextRole = event.target
                                    .value as AuthRole;
                                  setActionError(null);
                                  setActionNotice(null);
                                  setRoleDrafts((prev) => ({
                                    ...prev,
                                    [user.id]: nextRole,
                                  }));
                                }}
                                className="h-9 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-2.5 text-[13px] text-[var(--ink-primary)] disabled:opacity-60"
                              >
                                {AUTH_ROLES.map((role) => (
                                  <option key={role} value={role}>
                                    {formatRoleLabel(role)}
                                  </option>
                                ))}
                              </select>

                              <button
                                type="button"
                                disabled={isAnyMutationBusy || isRoleUnchanged}
                                onClick={() => void handleSaveRole(user)}
                                className="inline-flex min-h-[36px] items-center rounded-[4px] bg-[var(--accent)] px-3 text-[13px] font-medium text-white hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {isRowBusy && busyAction === "role"
                                  ? "Saving..."
                                  : "Save role"}
                              </button>
                            </div>
                          </td>

                          <td className="px-5 py-4 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {isSelfDeactivateBlocked && (
                                <InfoTip
                                  label="Account deactivation help"
                                  align="right"
                                >
                                  You cannot deactivate your own account.
                                </InfoTip>
                              )}

                              <button
                                type="button"
                                disabled={
                                  isAnyMutationBusy || isSelfDeactivateBlocked
                                }
                                onClick={() => void handleToggleStatus(user)}
                                className="inline-flex min-h-[36px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[13px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {isRowBusy && busyAction === "status"
                                  ? "Updating..."
                                  : user.isActive
                                    ? "Deactivate"
                                    : "Activate"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <PaginationControls
            page={page}
            totalPages={Math.max(1, meta.totalPages)}
            totalItems={meta.total}
            itemLabel="users"
            singularItemLabel="user"
            onPageChange={(nextPage) => {
              setRoleDrafts({});
              setPage(nextPage);
            }}
          />
        </>
      )}
    </div>
  );
}
