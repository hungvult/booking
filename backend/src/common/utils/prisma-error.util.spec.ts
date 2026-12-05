import { Prisma } from "@prisma/client";
import {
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
});
