import { formatSanitizedError, redactUriCredentials } from "./error.util";

describe("error.util", () => {
  it("masks URI credentials without stripping host or path", () => {
    const raw =
      "ECONNREFUSED postgresql://secret:pass@localhost:5432/booking and http://admin:pw@proxy:8080";
    expect(redactUriCredentials(raw)).toBe(
      "ECONNREFUSED postgresql://***@localhost:5432/booking and http://***@proxy:8080",
    );
  });

  it("formats Error messages and optional stacks with credential redaction", () => {
    const err = new Error("failed at postgresql://user:secret@db:5432/app");
    err.stack =
      "Error: failed at postgresql://user:secret@db:5432/app\n  at fn";

    expect(formatSanitizedError(err)).toBe(
      "failed at postgresql://***@db:5432/app",
    );
    expect(formatSanitizedError(err, true)).toBe(
      "Error: failed at postgresql://***@db:5432/app\n  at fn",
    );
  });

  it("handles Error with undefined stack when includeStack is true and non-Error values", () => {
    const err = new Error("postgresql://u:p@h/db");
    err.stack = undefined;

    expect(formatSanitizedError(err, true)).toBe("postgresql://***@h/db");
    expect(formatSanitizedError("postgresql://u:p@h/db")).toBe(
      "postgresql://***@h/db",
    );
  });
});
