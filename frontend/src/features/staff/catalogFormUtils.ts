import type { PaginationMeta } from "../catalog/catalogTypes";

export const MAX_CATEGORY_NAME_LENGTH = 120;
export const MAX_SERVICE_UNIT_NAME_LENGTH = 120;
export const MAX_PROVIDER_NAME_LENGTH = 160;
export const MAX_PROVIDER_ADDRESS_LENGTH = 255;
export const MAX_PROVIDER_PHONE_LENGTH = 40;
export const MAX_SERVICE_NAME_LENGTH = 160;
export const MAX_SERVICE_DESCRIPTION_LENGTH = 2000;
export const MAX_SERVICE_DURATION_MINUTES = 10_080;
export const MAX_SERVICE_PRICE_VND = 1_000_000_000;
export const MAX_SERVICE_CAPACITY = 10_000;

export const STAFF_PAGE_SIZE = 10;

export type ActiveStatusFilter = "" | "active" | "inactive";

export type CatalogEditorTarget =
  { mode: "create" } | { mode: "edit"; id: string } | null;

/** Maps UI active status select values to optional backend `isActive` query boolean. */
export function parseActiveStatusFilter(
  filter: ActiveStatusFilter,
): boolean | undefined {
  if (filter === "active") {
    return true;
  }
  if (filter === "inactive") {
    return false;
  }
  return undefined;
}

/** Builds a safe default PaginationMeta object before or after empty fetches. */
export function createEmptyMeta(limit = STAFF_PAGE_SIZE): PaginationMeta {
  return {
    total: 0,
    page: 1,
    limit,
    totalPages: 1,
  };
}
