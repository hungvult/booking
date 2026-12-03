import {
  NodeEnv,
  parseCorsOrigins,
  parseDurationToSeconds,
  validateEnv,
} from "./env.validation";

describe("validateEnv", () => {
  const validDatabaseUrl =
    "postgresql://booking:booking@localhost:5432/booking";
  const validAccessSecret = "unit-valid-jwt-access-secret-32-chars!";
  const validRefreshSecret = "unit-valid-jwt-refresh-secret-32-chars";
  const baseEnv = {
    DATABASE_URL: validDatabaseUrl,
    JWT_ACCESS_SECRET: validAccessSecret,
    JWT_REFRESH_SECRET: validRefreshSecret,
  };

  it("applies defaults for optional settings when omitted", () => {
    const result = validateEnv(baseEnv);

    expect(result.NODE_ENV).toBe(NodeEnv.Development);
    expect(result.PORT).toBe(3000);
    expect(result.DATABASE_URL).toBe(validDatabaseUrl);
    expect(result.JWT_ACCESS_SECRET).toBe(validAccessSecret);
    expect(result.JWT_REFRESH_SECRET).toBe(validRefreshSecret);
    expect(result.JWT_ACCESS_EXPIRES_IN).toBe("15m");
    expect(result.JWT_REFRESH_EXPIRES_IN).toBe("7d");
    expect(result.CORS_ORIGIN).toBe(
      "http://localhost:5173,http://localhost:8080",
    );
    expect(result.COOKIE_SECURE).toBe(false);
  });

  it("applies defaults when optional fields are explicitly undefined", () => {
    const result = validateEnv({
      ...baseEnv,
      NODE_ENV: undefined,
      PORT: undefined,
      JWT_ACCESS_EXPIRES_IN: undefined,
      JWT_REFRESH_EXPIRES_IN: undefined,
      CORS_ORIGIN: undefined,
      COOKIE_SECURE: undefined,
    });

    expect(result.NODE_ENV).toBe(NodeEnv.Development);
    expect(result.PORT).toBe(3000);
    expect(result.JWT_ACCESS_EXPIRES_IN).toBe("15m");
    expect(result.JWT_REFRESH_EXPIRES_IN).toBe("7d");
    expect(result.CORS_ORIGIN).toBe(
      "http://localhost:5173,http://localhost:8080",
    );
    expect(result.COOKIE_SECURE).toBe(false);
  });

  it("strips extraneous environment variables", () => {
    const result = validateEnv({
      ...baseEnv,
      EXTRA_KEY: "leaked",
      PATH: "/usr/bin",
    });

    expect(Object.keys(result).sort()).toEqual([
      "COOKIE_SECURE",
      "CORS_ORIGIN",
      "DATABASE_URL",
      "JWT_ACCESS_EXPIRES_IN",
      "JWT_ACCESS_SECRET",
      "JWT_REFRESH_EXPIRES_IN",
      "JWT_REFRESH_SECRET",
      "NODE_ENV",
      "PORT",
    ]);
    expect("EXTRA_KEY" in result).toBe(false);
    expect("PATH" in result).toBe(false);
  });

  it.each([
    ["development", NodeEnv.Development],
    ["test", NodeEnv.Test],
    ["production", NodeEnv.Production],
  ])("accepts valid NODE_ENV %j", (raw, expected) => {
    const result = validateEnv({
      ...baseEnv,
      NODE_ENV: raw,
    });

    expect(result.NODE_ENV).toBe(expected);
  });

  it.each([
    ["1", 1],
    ["4000", 4000],
    ["65535", 65535],
    [4000, 4000],
  ])("accepts valid PORT boundary %j", (raw, expected) => {
    const result = validateEnv({
      ...baseEnv,
      PORT: raw,
    });

    expect(result.PORT).toBe(expected);
  });

  it.each([
    "postgres://user:pass@db.internal:5432/booking",
    "postgresql://booking:booking@localhost:5432/booking?schema=public",
    "postgresql:///booking?host=/var/run/postgresql",
  ])("accepts valid PostgreSQL DATABASE_URL %j", (url) => {
    const result = validateEnv({ ...baseEnv, DATABASE_URL: url });

    expect(result.DATABASE_URL).toBe(url);
  });

  it("rejects missing DATABASE_URL", () => {
    expect(() =>
      validateEnv({
        JWT_ACCESS_SECRET: validAccessSecret,
        JWT_REFRESH_SECRET: validRefreshSecret,
      }),
    ).toThrow(/DATABASE_URL/);
  });

  it.each([
    "",
    "   ",
    "http://localhost:5432/booking",
    "postgresql:///",
    "postgresql://:",
    "postgresql://localhost:notaport/db",
    "postgresql://localhost:5432/",
    "postgresql://localhost:5432/db/extra",
  ])("rejects malformed DATABASE_URL %j", (url) => {
    expect(() => validateEnv({ ...baseEnv, DATABASE_URL: url })).toThrow(
      /DATABASE_URL/,
    );
  });

  it.each([
    "",
    "   ",
    "0",
    "-1",
    "65536",
    "70000",
    "3000.5",
    "abc",
    "0x10",
    "1e3",
    "+3000",
    " 3000 ",
    true,
    null,
  ])("rejects invalid PORT value %j", (port) => {
    expect(() => validateEnv({ ...baseEnv, PORT: port })).toThrow(/PORT/);
  });

  it.each(["staging", ""])("rejects unsupported NODE_ENV %j", (nodeEnv) => {
    expect(() => validateEnv({ ...baseEnv, NODE_ENV: nodeEnv })).toThrow(
      /NODE_ENV/,
    );
  });

  it("aggregates multiple validation errors into one message", () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        NODE_ENV: "staging",
        PORT: "0x10",
        DATABASE_URL: "postgresql:///",
      }),
    ).toThrow(/NODE_ENV[\s\S]*; [\s\S]*PORT[\s\S]*; [\s\S]*DATABASE_URL/);
  });

  it("trims valid JWT secrets and rejects missing, short, blank, non-string, or identical secrets", () => {
    const trimmed = validateEnv({
      DATABASE_URL: validDatabaseUrl,
      JWT_ACCESS_SECRET: `  ${validAccessSecret}  `,
      JWT_REFRESH_SECRET: `  ${validRefreshSecret}  `,
    });
    expect(trimmed.JWT_ACCESS_SECRET).toBe(validAccessSecret);
    expect(trimmed.JWT_REFRESH_SECRET).toBe(validRefreshSecret);

    for (const bad of [undefined, "", "   ", "too-short", 12345]) {
      expect(() =>
        validateEnv({
          DATABASE_URL: validDatabaseUrl,
          JWT_ACCESS_SECRET: bad,
          JWT_REFRESH_SECRET: validRefreshSecret,
        }),
      ).toThrow(/JWT_ACCESS_SECRET/);

      expect(() =>
        validateEnv({
          DATABASE_URL: validDatabaseUrl,
          JWT_ACCESS_SECRET: validAccessSecret,
          JWT_REFRESH_SECRET: bad,
        }),
      ).toThrow(/JWT_REFRESH_SECRET/);
    }

    expect(() =>
      validateEnv({
        DATABASE_URL: validDatabaseUrl,
        JWT_ACCESS_SECRET: validAccessSecret,
        JWT_REFRESH_SECRET: `  ${validAccessSecret}  `,
      }),
    ).toThrow(/JWT_REFRESH_SECRET/);
  });

  it("parses and bounds JWT duration strings", () => {
    expect(parseDurationToSeconds("1s")).toBe(1);
    expect(parseDurationToSeconds("15m")).toBe(900);
    expect(parseDurationToSeconds("2h")).toBe(7200);
    expect(parseDurationToSeconds("7d")).toBe(604800);
    expect(parseDurationToSeconds("365d")).toBe(31536000);

    for (const invalid of [
      "",
      "0m",
      "-5m",
      "abc",
      "1.5h",
      "366d",
      "99999999s",
    ]) {
      expect(() => parseDurationToSeconds(invalid)).toThrow();
      expect(() =>
        validateEnv({ ...baseEnv, JWT_ACCESS_EXPIRES_IN: invalid }),
      ).toThrow(/JWT_ACCESS_EXPIRES_IN/);
      expect(() =>
        validateEnv({ ...baseEnv, JWT_REFRESH_EXPIRES_IN: invalid }),
      ).toThrow(/JWT_REFRESH_EXPIRES_IN/);
    }
  });

  it("parses canonical CORS origins and rejects wildcards, empty segments, paths, or userinfo", () => {
    expect(
      parseCorsOrigins(" http://localhost:5173 , https://app.booking.local "),
    ).toEqual(["http://localhost:5173", "https://app.booking.local"]);

    for (const invalid of [
      "",
      "*",
      "not-a-url",
      "http://localhost:5173,*",
      "http://localhost:5173,",
      "http://localhost:5173/",
      "http://localhost:5173/api",
      "http://localhost:5173?foo=bar",
      "http://localhost:5173#hash",
      "http://user:pass@localhost:5173",
      "ftp://localhost:5173",
    ]) {
      expect(() => parseCorsOrigins(invalid)).toThrow();
      expect(() => validateEnv({ ...baseEnv, CORS_ORIGIN: invalid })).toThrow(
        /CORS_ORIGIN/,
      );
    }
  });

  it("strictly parses COOKIE_SECURE booleans and rejects invalid values", () => {
    expect(
      validateEnv({ ...baseEnv, COOKIE_SECURE: "true" }).COOKIE_SECURE,
    ).toBe(true);
    expect(
      validateEnv({ ...baseEnv, COOKIE_SECURE: "false" }).COOKIE_SECURE,
    ).toBe(false);
    expect(validateEnv({ ...baseEnv, COOKIE_SECURE: true }).COOKIE_SECURE).toBe(
      true,
    );
    expect(
      validateEnv({ ...baseEnv, COOKIE_SECURE: false }).COOKIE_SECURE,
    ).toBe(false);

    for (const invalid of ["", "yes", "1", "0", 1, null]) {
      expect(() => validateEnv({ ...baseEnv, COOKIE_SECURE: invalid })).toThrow(
        /COOKIE_SECURE/,
      );
    }
  });
});
