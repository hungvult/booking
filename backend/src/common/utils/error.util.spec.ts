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

  it("masks password= and pwd= query/DSN parameters case-insensitively without altering passwordHash= or path @", () => {
    expect(
      redactUriCredentials(
        "connect https://db.local:5432/app?sslmode=require&password=s3cr3t@1&Password=UPPER&pwd=abc#frag",
      ),
    ).toBe(
      "connect https://db.local:5432/app?sslmode=require&password=***&Password=***&pwd=***#frag",
    );

    expect(
      redactUriCredentials(
        "postgresql://u:p@h/db?password=a@b@c&pwd='my secret'&Password=\"abc;def\"",
      ),
    ).toBe("postgresql://***@h/db?password=***&pwd=***&Password=***");

    expect(
      redactUriCredentials(
        "host=localhost pwd=inline_secret dbname=app passwordHash=kept https://docs.example.com/@me",
      ),
    ).toBe(
      "host=localhost pwd=*** dbname=app passwordHash=kept https://docs.example.com/@me",
    );
  });
});
