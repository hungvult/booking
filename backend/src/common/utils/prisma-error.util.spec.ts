import { Prisma } from "@prisma/client";
import {
  isPostgresExclusionViolationError,
  isPrismaRecordNotFoundError,
  isPrismaUniqueConstraintError,
} from "./prisma-error.util";

describe("prisma-error.util", () => {
  it("detects P2002 unique constraint and P2025 missing record errors cleanly", () => {
    const uniqueErr = new Prisma.PrismaClientKnownRequestError("dup", {
      code: "P2002",
      clientVersion: "6.19.3",
    });
    const notFoundErr = new Prisma.PrismaClientKnownRequestError("missing", {
      code: "P2025",
      clientVersion: "6.19.3",
    });
    const otherErr = new Prisma.PrismaClientKnownRequestError("fk", {
      code: "P2003",
      clientVersion: "6.19.3",
    });

    expect(isPrismaUniqueConstraintError(uniqueErr)).toBe(true);
    expect(isPrismaUniqueConstraintError(notFoundErr)).toBe(false);
    expect(isPrismaUniqueConstraintError(new Error("generic"))).toBe(false);

    expect(isPrismaRecordNotFoundError(notFoundErr)).toBe(true);
    expect(isPrismaRecordNotFoundError(otherErr)).toBe(false);
    expect(isPrismaRecordNotFoundError(null)).toBe(false);
  });

  it("detects PostgreSQL exclusion violation errors across Prisma and driver shapes", () => {
    const unknownConstraintErr = new Prisma.PrismaClientUnknownRequestError(
      'ERROR: conflicting key value violates exclusion constraint "schedules_unit_overlap_excl"',
      { clientVersion: "6.19.3" },
    );
    const unknownSqlStateErr = new Prisma.PrismaClientUnknownRequestError(
      "ConnectorError: SQLSTATE 23p01",
      { clientVersion: "6.19.3" },
    );
    const plainMessageErr = new Error(
      "violates exclusion constraint on schedules",
    );
    const knownP2010MetaErr = new Prisma.PrismaClientKnownRequestError(
      "Raw query failed",
      {
        code: "P2010",
        clientVersion: "6.19.3",
        meta: { code: "23P01", message: "conflicting key value" },
      },
    );
    const knownP2010MessageErr = new Prisma.PrismaClientKnownRequestError(
      'Raw query failed. Message: `violates constraint "schedules_unit_overlap_excl"`',
      {
        code: "P2010",
        clientVersion: "6.19.3",
        meta: { code: "OTHER" },
      },
    );
    const rawDriverErr = { code: "23P01", detail: "Key conflicts" };

    expect(isPostgresExclusionViolationError(unknownConstraintErr)).toBe(true);
    expect(isPostgresExclusionViolationError(unknownSqlStateErr)).toBe(true);
    expect(isPostgresExclusionViolationError(plainMessageErr)).toBe(true);
    expect(isPostgresExclusionViolationError(knownP2010MetaErr)).toBe(true);
    expect(isPostgresExclusionViolationError(knownP2010MessageErr)).toBe(true);
    expect(isPostgresExclusionViolationError(rawDriverErr)).toBe(true);
  });

  it("returns false for non-exclusion errors and invalid values", () => {
    const unknownUnrelatedErr = new Prisma.PrismaClientUnknownRequestError(
      "connection reset by peer",
      { clientVersion: "6.19.3" },
    );
    const knownP2010OtherErr = new Prisma.PrismaClientKnownRequestError(
      "Raw query failed",
      {
        code: "P2010",
        clientVersion: "6.19.3",
        meta: { code: "23505" },
      },
    );
    const knownP2002Err = new Prisma.PrismaClientKnownRequestError("dup", {
      code: "P2002",
      clientVersion: "6.19.3",
    });

    expect(isPostgresExclusionViolationError(unknownUnrelatedErr)).toBe(false);
    expect(isPostgresExclusionViolationError(knownP2010OtherErr)).toBe(false);
    expect(isPostgresExclusionViolationError(knownP2002Err)).toBe(false);
    expect(isPostgresExclusionViolationError(new Error("generic error"))).toBe(
      false,
    );
    expect(isPostgresExclusionViolationError({ code: "23505" })).toBe(false);
    expect(isPostgresExclusionViolationError(null)).toBe(false);
    expect(isPostgresExclusionViolationError(undefined)).toBe(false);
    expect(isPostgresExclusionViolationError("23P01")).toBe(false);
  });
});
