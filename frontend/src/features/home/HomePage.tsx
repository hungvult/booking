import { MapPin, RotateCcw, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { extractApiError } from "../../api/errors";
import type { ApiErrorInfo } from "../../api/errors";
import { useAppSelector } from "../../app/hooks";
import { ApiErrorBanner } from "../../components/ApiErrorBanner";
import { InfoTip } from "../../components/InfoTip";
import { PaginationControls } from "../../components/PaginationControls";
import { StatusBadge } from "../../components/StatusBadge";
import {
  selectCurrentUser,
  selectSessionStatus,
} from "../../features/auth/authSlice";
import { resolveRoleHomePath } from "../../features/auth/authUtils";
import {
  listPublicCategories,
  listPublicProviders,
  listPublicServices,
} from "../../features/catalog/catalogApi";
import { BOOKING_MODES } from "../../features/catalog/catalogTypes";
import type {
  BookingMode,
  Category,
  PaginationMeta,
  Provider as CatalogProvider,
  ServiceSummary,
} from "../../features/catalog/catalogTypes";
import { formatBookingModeLabel, formatVnd } from "../../utils/formatters";

const PAGE_SIZE_OPTIONS = [6, 9, 12, 20] as const;

function parseOptionalPriceFilter(rawValue: string): {
  value: number | undefined;
  error: string | null;
} {
  const trimmed = rawValue.trim();
  if (!trimmed) {
    return { value: undefined, error: null };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0 || !Number.isInteger(parsed)) {
    return {
      value: undefined,
      error: "Price must be a whole number of 0 ₫ or more.",
    };
  }
  return { value: parsed, error: null };
}

const DEFAULT_META: PaginationMeta = {
  total: 0,
  page: 1,
  limit: 6,
  totalPages: 1,
};

interface CatalogFetchState {
  queryKey: string;
  services: ServiceSummary[];
  meta: PaginationMeta;
  error: ApiErrorInfo | null;
}

export function HomePage() {
  const location = useLocation();
  const status = useAppSelector(selectSessionStatus);
  const currentUser = useAppSelector(selectCurrentUser);

  const [searchInput, setSearchInput] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [providerId, setProviderId] = useState("");
  const [bookingMode, setBookingMode] = useState<"" | BookingMode>("");
  const [minPriceInput, setMinPriceInput] = useState("");
  const [maxPriceInput, setMaxPriceInput] = useState("");
  const [pageSize, setPageSize] = useState<number>(6);
  const [page, setPage] = useState<number>(1);
  const [reloadTick, setReloadTick] = useState(0);

  const [categories, setCategories] = useState<Category[]>([]);
  const [providers, setProviders] = useState<CatalogProvider[]>([]);
  const [catalogState, setCatalogState] = useState<CatalogFetchState | null>(
    null,
  );

  const workspacePath = currentUser
    ? resolveRoleHomePath(currentUser.role, currentUser.permissions)
    : "/login";

  useEffect(() => {
    if (!location.hash) {
      return;
    }
    const targetId = location.hash.slice(1);
    const element = document.getElementById(targetId);
    const prefersReducedMotion =
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    element?.scrollIntoView?.({
      behavior: prefersReducedMotion ? "auto" : "smooth",
      block: "start",
    });
  }, [location.hash]);

  useEffect(() => {
    let cancelled = false;

    void Promise.allSettled([
      listPublicCategories({ limit: 50 }),
      listPublicProviders({ limit: 50 }),
    ]).then(([categoryResult, providerResult]) => {
      if (cancelled) {
        return;
      }
      if (categoryResult.status === "fulfilled") {
        setCategories(categoryResult.value.data);
      }
      if (providerResult.status === "fulfilled") {
        setProviders(providerResult.value.data);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  const minPriceResult = useMemo(
    () => parseOptionalPriceFilter(minPriceInput),
    [minPriceInput],
  );
  const maxPriceResult = useMemo(
    () => parseOptionalPriceFilter(maxPriceInput),
    [maxPriceInput],
  );
  const priceValidationError = useMemo(() => {
    if (minPriceResult.error) {
      return minPriceResult.error;
    }
    if (maxPriceResult.error) {
      return maxPriceResult.error;
    }
    if (
      minPriceResult.value !== undefined &&
      maxPriceResult.value !== undefined &&
      minPriceResult.value > maxPriceResult.value
    ) {
      return "Minimum price cannot exceed maximum price.";
    }
    return null;
  }, [maxPriceResult, minPriceResult]);

  const trimmedSearch = searchInput.trim();

  const activeQueryKey = useMemo(() => {
    if (priceValidationError !== null) {
      return null;
    }
    return JSON.stringify({
      search: trimmedSearch,
      categoryId,
      providerId,
      bookingMode,
      minPrice: minPriceResult.value ?? null,
      maxPrice: maxPriceResult.value ?? null,
      page,
      limit: pageSize,
      reloadTick,
    });
  }, [
    bookingMode,
    categoryId,
    maxPriceResult.value,
    minPriceResult.value,
    page,
    pageSize,
    priceValidationError,
    providerId,
    reloadTick,
    trimmedSearch,
  ]);

  useEffect(() => {
    if (activeQueryKey === null) {
      return;
    }

    let cancelled = false;

    void listPublicServices({
      search: trimmedSearch,
      categoryId,
      providerId,
      bookingMode: bookingMode || undefined,
      minPrice: minPriceResult.value,
      maxPrice: maxPriceResult.value,
      page,
      limit: pageSize,
    })
      .then((response) => {
        if (cancelled) {
          return;
        }
        setCatalogState({
          queryKey: activeQueryKey,
          services: response.data,
          meta: response.meta,
          error: null,
        });
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return;
        }
        setCatalogState({
          queryKey: activeQueryKey,
          services: [],
          meta: DEFAULT_META,
          error: extractApiError(error),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [
    activeQueryKey,
    bookingMode,
    categoryId,
    maxPriceResult.value,
    minPriceResult.value,
    page,
    pageSize,
    providerId,
    trimmedSearch,
  ]);

  const isLoadingServices =
    activeQueryKey !== null && catalogState?.queryKey !== activeQueryKey;
  const services = catalogState?.services ?? [];
  const meta = catalogState?.meta ?? DEFAULT_META;
  const servicesError =
    activeQueryKey !== null && catalogState?.queryKey === activeQueryKey
      ? catalogState.error
      : null;

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
    categoryId ||
    providerId ||
    bookingMode ||
    minPriceInput.trim() ||
    maxPriceInput.trim(),
  );

  const resetFilters = () => {
    setSearchInput("");
    setCategoryId("");
    setProviderId("");
    setBookingMode("");
    setMinPriceInput("");
    setMaxPriceInput("");
    setPage(1);
  };

  return (
    <div id="overview" className="space-y-6 text-left">
      <section className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-6 sm:p-8">
        <div className="max-w-[60ch] space-y-3">
          <h1 className="text-[clamp(28px,4vw,38px)] leading-[1.15] font-semibold tracking-[-0.025em] text-[var(--ink-primary)]">
            Book trusted local services
          </h1>
          <p className="text-[15px] leading-[1.5] text-[var(--ink-muted)]">
            Browse open times, compare prices, and reserve your spot.
          </p>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <a
            href="#catalog-explorer"
            className="inline-flex min-h-[40px] items-center rounded-[4px] bg-[var(--accent)] px-4 text-[14px] font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            Browse services
          </a>

          {status === "authenticated" && currentUser ? (
            <Link
              to={workspacePath}
              className="inline-flex min-h-[40px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-4 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
            >
              Open workspace
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="inline-flex min-h-[40px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-4 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
              >
                Sign in
              </Link>
              <Link
                to="/register"
                className="inline-flex min-h-[40px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-4 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
              >
                Create account
              </Link>
            </>
          )}
        </div>
      </section>

      <section id="catalog-explorer" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-[19px] font-semibold tracking-[-0.015em] text-[var(--ink-primary)]">
              Services
            </h2>
            <p className="text-[14px] text-[var(--ink-muted)]">
              Filter by category, venue, booking type, or price.
            </p>
          </div>

          {!isLoadingServices && !servicesError && (
            <p className="tabular-nums text-[13px] font-medium text-[var(--ink-muted)]">
              {meta.total} {meta.total === 1 ? "service" : "services"}
            </p>
          )}
        </div>

        <div className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-4 sm:p-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="space-y-1.5 sm:col-span-2">
              <label
                htmlFor="catalog-search"
                className="block text-[12px] font-medium text-[var(--ink-muted)]"
              >
                Search services
              </label>
              <div className="relative">
                <Search
                  size={16}
                  strokeWidth={1.75}
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--ink-muted)]"
                />
                <input
                  id="catalog-search"
                  type="search"
                  value={searchInput}
                  onChange={(event) => {
                    setSearchInput(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Search by name or venue"
                  className="min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] pr-3 pl-9 text-[14px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] hover:border-[var(--border-strong)]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="catalog-category"
                className="block text-[12px] font-medium text-[var(--ink-muted)]"
              >
                Category
              </label>
              <select
                id="catalog-category"
                value={categoryId}
                onChange={(event) => {
                  setCategoryId(event.target.value);
                  setPage(1);
                }}
                className="min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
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
                htmlFor="catalog-provider"
                className="block text-[12px] font-medium text-[var(--ink-muted)]"
              >
                Provider
              </label>
              <select
                id="catalog-provider"
                value={providerId}
                onChange={(event) => {
                  setProviderId(event.target.value);
                  setPage(1);
                }}
                className="min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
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
              <div className="flex items-center justify-between gap-1">
                <label
                  htmlFor="catalog-booking-mode"
                  className="block text-[12px] font-medium text-[var(--ink-muted)]"
                >
                  Booking type
                </label>
                <InfoTip label="Booking type details" align="right">
                  Shared books individual seats. Private reserves the entire
                  slot.
                </InfoTip>
              </div>
              <select
                id="catalog-booking-mode"
                value={bookingMode}
                onChange={(event) => {
                  setBookingMode(event.target.value as "" | BookingMode);
                  setPage(1);
                }}
                className="min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
              >
                <option value="">All booking types</option>
                {BOOKING_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {formatBookingModeLabel(mode)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="catalog-min-price"
                  className="block text-[12px] font-medium text-[var(--ink-muted)]"
                >
                  Min price (₫)
                </label>
                <input
                  id="catalog-min-price"
                  type="number"
                  min={0}
                  step={10000}
                  value={minPriceInput}
                  onChange={(event) => {
                    setMinPriceInput(event.target.value);
                    setPage(1);
                  }}
                  placeholder="0"
                  className="tabular-nums min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-2.5 text-[14px] text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="catalog-max-price"
                  className="block text-[12px] font-medium text-[var(--ink-muted)]"
                >
                  Max price (₫)
                </label>
                <input
                  id="catalog-max-price"
                  type="number"
                  min={0}
                  step={10000}
                  value={maxPriceInput}
                  onChange={(event) => {
                    setMaxPriceInput(event.target.value);
                    setPage(1);
                  }}
                  placeholder="500000"
                  className="tabular-nums min-h-[38px] w-full rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-2.5 text-[14px] text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
                />
              </div>
            </div>
          </div>

          {priceValidationError && (
            <div
              role="alert"
              className="mt-3 rounded-[4px] border border-[var(--brick-border)] bg-[var(--brick-soft)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--brick)]"
            >
              {priceValidationError}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-rule)] pt-3">
            <div className="flex items-center gap-2 text-[13px] text-[var(--ink-muted)]">
              <label htmlFor="catalog-page-size">Per page</label>
              <select
                id="catalog-page-size"
                value={pageSize}
                onChange={(event) => {
                  setPageSize(Number(event.target.value));
                  setPage(1);
                }}
                className="tabular-nums min-h-[34px] rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-2.5 text-[13px] text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
              >
                {PAGE_SIZE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
              >
                <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>Reset filters</span>
              </button>
            )}
          </div>
        </div>

        {isLoadingServices ? (
          <div
            role="status"
            aria-live="polite"
            className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-6 text-[14px] text-[var(--ink-muted)]"
          >
            Loading services...
          </div>
        ) : servicesError ? (
          <div className="space-y-3">
            <ApiErrorBanner error={servicesError} />
            <button
              type="button"
              onClick={() => setReloadTick((prev) => prev + 1)}
              className="inline-flex min-h-[38px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3.5 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
            >
              Retry
            </button>
          </div>
        ) : services.length === 0 ? (
          <div className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-6">
            <p className="text-[15px] font-medium text-[var(--ink-primary)]">
              No matching services
            </p>
            <p className="mt-1 text-[14px] text-[var(--ink-muted)]">
              Clear your filters to see all available services.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-4 inline-flex min-h-[38px] items-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3.5 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {services.map((service) => (
              <article
                key={service.id}
                className="flex flex-col justify-between rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[12px] font-medium text-[var(--ink-muted)]">
                      {service.category.name}
                    </span>
                    <StatusBadge status={service.bookingMode} />
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="text-[16px] leading-[1.3] font-semibold text-[var(--ink-primary)]">
                      {service.name}
                    </h3>
                    {service.description && (
                      <p className="text-[14px] text-[var(--ink-muted)]">
                        {service.description}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1 pt-1">
                    <p className="text-[13px] font-medium text-[var(--ink-primary)]">
                      {service.provider.name}
                    </p>
                    {service.provider.address && (
                      <p className="flex items-start gap-1.5 text-[13px] text-[var(--ink-muted)]">
                        <MapPin
                          size={16}
                          strokeWidth={1.75}
                          aria-hidden="true"
                          className="mt-0.5 shrink-0"
                        />
                        <span>{service.provider.address}</span>
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-4 space-y-3 border-t border-[var(--border-rule)] pt-3.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="tabular-nums text-[17px] font-semibold text-[var(--ink-primary)]">
                      {formatVnd(service.price)}
                    </span>
                    <div className="tabular-nums flex items-center gap-3 text-[13px] text-[var(--ink-muted)]">
                      <span>{service.durationMinutes} min</span>
                      <span>
                        {service.capacity}{" "}
                        {service.capacity === 1 ? "seat" : "seats"}
                      </span>
                    </div>
                  </div>

                  <Link
                    to={`/services/${encodeURIComponent(service.id)}`}
                    className="inline-flex min-h-[38px] w-full items-center justify-center rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-surface)] px-3.5 text-[14px] font-medium text-[var(--ink-primary)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
                  >
                    View times
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}

        {!isLoadingServices && !servicesError && (
          <PaginationControls
            page={meta.page}
            totalPages={Math.max(1, meta.totalPages)}
            totalItems={meta.total}
            itemLabel="services"
            singularItemLabel="service"
            onPageChange={setPage}
          />
        )}
      </section>

      <section className="rounded-[6px] border border-[var(--border-rule)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <details>
          <summary className="cursor-pointer select-none text-[15px] font-semibold text-[var(--ink-primary)] hover:text-[var(--accent)]">
            Cancellation policy
          </summary>

          <div className="mt-4 grid gap-4 border-t border-[var(--border-rule)] pt-4 md:grid-cols-3">
            <div className="rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] p-4">
              <p className="text-[13px] font-medium text-[var(--ink-primary)]">
                Before confirmation
              </p>
              <p className="tabular-nums mt-1 text-[20px] font-semibold text-[var(--accent)]">
                {formatVnd(0)}
              </p>
              <p className="mt-1 text-[13px] text-[var(--ink-muted)]">
                Free while your request awaits confirmation.
              </p>
            </div>

            <div className="rounded-[4px] border border-[var(--border-rule)] bg-[var(--bg-ground)] p-4">
              <p className="text-[13px] font-medium text-[var(--ink-primary)]">
                24 hours or more ahead
              </p>
              <p className="tabular-nums mt-1 text-[20px] font-semibold text-[var(--accent)]">
                {formatVnd(0)}
              </p>
              <p className="mt-1 text-[13px] text-[var(--ink-muted)]">
                Free when cancelling at least 24 hours before start time.
              </p>
            </div>

            <div className="rounded-[4px] border border-[var(--ochre-border)] bg-[var(--ochre-soft)] p-4">
              <p className="text-[13px] font-medium text-[var(--ink-primary)]">
                Within 24 hours
              </p>
              <p className="tabular-nums mt-1 text-[20px] font-semibold text-[var(--ochre)]">
                50% ({formatVnd(75000)} per {formatVnd(150000)})
              </p>
              <p className="mt-1 text-[13px] text-[var(--ink-muted)]">
                Half-price fee applies inside 24 hours of start time.
              </p>
            </div>
          </div>
        </details>
      </section>
    </div>
  );
}
