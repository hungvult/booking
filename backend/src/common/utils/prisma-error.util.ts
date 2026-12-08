import { Prisma } from "@prisma/client";

const EXCLUSION_VIOLATION_PATTERN =
  /schedules_unit_overlap_excl|exclusion constraint|\b23P01\b/i;

/** Returns `true` when `error` is a Prisma unique constraint violation (`P2002`). */
export function isPrismaUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

/** Returns `true` when `error` is a Prisma missing record error (`P2025`). */
export function isPrismaRecordNotFoundError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2025"
  );
}

/**
 * Returns `true` when `error` is a PostgreSQL exclusion constraint violation (`23P01`).
 */
export function isPostgresExclusionViolationError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code !== "P2010") {
      return false;
    }

    return (
      error.meta?.code === "23P01" ||
      EXCLUSION_VIOLATION_PATTERN.test(error.message)
    );
  }

  if ("code" in error && (error as { code?: unknown }).code === "23P01") {
    return true;
  }

  if (
    error instanceof Prisma.PrismaClientUnknownRequestError ||
    error instanceof Error
  ) {
    return EXCLUSION_VIOLATION_PATTERN.test(error.message);
  }

  return false;
}
