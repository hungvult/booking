import { NodeEnv, validateEnv } from "./env.validation";

describe("validateEnv", () => {
  const validDatabaseUrl =
    "postgresql://booking:booking@localhost:5432/booking";

  it("applies defaults for NODE_ENV and PORT when omitted", () => {
    const result = validateEnv({ DATABASE_URL: validDatabaseUrl });

    expect(result.NODE_ENV).toBe(NodeEnv.Development);
    expect(result.PORT).toBe(3000);
    expect(result.DATABASE_URL).toBe(validDatabaseUrl);
  });

  it("applies defaults when NODE_ENV and PORT are explicitly undefined", () => {
    const result = validateEnv({
      NODE_ENV: undefined,
      PORT: undefined,
      DATABASE_URL: validDatabaseUrl,
    });

    expect(result.NODE_ENV).toBe(NodeEnv.Development);
    expect(result.PORT).toBe(3000);
  });

  it("strips extraneous environment variables", () => {
    const result = validateEnv({
      DATABASE_URL: validDatabaseUrl,
      EXTRA_KEY: "leaked",
      PATH: "/usr/bin",
    });

    expect(Object.keys(result).sort()).toEqual([
      "DATABASE_URL",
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
      NODE_ENV: raw,
      DATABASE_URL: validDatabaseUrl,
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
      PORT: raw,
      DATABASE_URL: validDatabaseUrl,
    });

    expect(result.PORT).toBe(expected);
  });

  it.each([
    "postgres://user:pass@db.internal:5432/booking",
    "postgresql://booking:booking@localhost:5432/booking?schema=public",
    "postgresql:///booking?host=/var/run/postgresql",
  ])("accepts valid PostgreSQL DATABASE_URL %j", (url) => {
    const result = validateEnv({ DATABASE_URL: url });

    expect(result.DATABASE_URL).toBe(url);
  });

  it("rejects missing DATABASE_URL", () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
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
    expect(() => validateEnv({ DATABASE_URL: url })).toThrow(/DATABASE_URL/);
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
    expect(() =>
      validateEnv({ DATABASE_URL: validDatabaseUrl, PORT: port }),
    ).toThrow(/PORT/);
  });

  it.each(["staging", ""])("rejects unsupported NODE_ENV %j", (nodeEnv) => {
    expect(() =>
      validateEnv({ DATABASE_URL: validDatabaseUrl, NODE_ENV: nodeEnv }),
    ).toThrow(/NODE_ENV/);
  });

  it("aggregates multiple validation errors into one message", () => {
    expect(() =>
      validateEnv({
        NODE_ENV: "staging",
        PORT: "0x10",
        DATABASE_URL: "postgresql:///",
      }),
    ).toThrow(/NODE_ENV[\s\S]*; [\s\S]*PORT[\s\S]*; [\s\S]*DATABASE_URL/);
  });

  it("preserves trimmed JWT_ACCESS_SECRET when provided and omits blank strings", () => {
    const withSecret = validateEnv({
      DATABASE_URL: validDatabaseUrl,
      JWT_ACCESS_SECRET: "  my-access-secret  ",
    });
    expect(withSecret.JWT_ACCESS_SECRET).toBe("my-access-secret");

    const blankSecret = validateEnv({
      DATABASE_URL: validDatabaseUrl,
      JWT_ACCESS_SECRET: "   ",
    });
    expect(blankSecret.JWT_ACCESS_SECRET).toBeUndefined();
    expect("JWT_ACCESS_SECRET" in blankSecret).toBe(false);
    expect(Object.keys(blankSecret).sort()).toEqual([
      "DATABASE_URL",
      "NODE_ENV",
      "PORT",
    ]);
  });

  it("rejects non-string JWT_ACCESS_SECRET", () => {
    expect(() =>
      validateEnv({
        DATABASE_URL: validDatabaseUrl,
        JWT_ACCESS_SECRET: 12345,
      }),
    ).toThrow(/JWT_ACCESS_SECRET/);
  });
});
