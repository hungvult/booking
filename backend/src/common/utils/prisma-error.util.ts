import { Prisma } from "@prisma/client";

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
