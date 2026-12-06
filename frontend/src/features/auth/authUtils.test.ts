import { describe, expect, it } from "vitest";
import { ROLE_PERMISSIONS } from "./authTypes";
import {
  getUtf8ByteLength,
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  readSafeRedirectFromState,
  resolveRoleHomePath,
  sanitizeRedirectTarget,
  validateLoginInput,
  validateRegisterInput,
} from "./authUtils";

describe("authUtils", () => {
  it("computes UTF-8 byte lengths accurately for multibyte characters", () => {
    expect(getUtf8ByteLength("abc")).toBe(3);
    // 25 UTF-16 chars * 3 UTF-8 bytes each = 75 bytes (> 72 bcrypt limit)
    const multibyte = "ệ".repeat(25);
    expect(multibyte.length).toBe(25);
    expect(getUtf8ByteLength(multibyte)).toBe(75);
  });

  it("validates login credentials aligned with backend LoginDto", () => {
    expect(
      validateLoginInput({
        email: "Customer@Booking.Local",
        password: "Password123!",
      }),
    ).toEqual({});

    expect(validateLoginInput({ email: "not-an-email", password: "" })).toEqual(
      {
        email: "Enter a valid email address.",
        password: "Password is required.",
      },
    );

    expect(
      validateLoginInput({
        email: "a@b.co",
        password: "ệ".repeat(25),
      }),
    ).toEqual({
      password: "Password must not exceed 72 UTF-8 bytes.",
    });
  });

  it("validates registration inputs aligned with backend RegisterDto", () => {
    expect(
      validateRegisterInput({
        fullName: "  Alex Nguyen  ",
        email: "alex@booking.local",
        password: "StrongPassword1!",
      }),
    ).toEqual({});

    expect(
      validateRegisterInput({
        fullName: "A",
        email: `${"a".repeat(250)}@example.com`,
        password: "short",
      }),
    ).toEqual({
      fullName: "Full name must be between 2 and 120 characters.",
      email: "Email must not exceed 255 characters.",
      password: "Password must be at least 8 characters.",
    });
  });

  it("rejects unsafe redirect targets and prevents open redirects", () => {
    expect(sanitizeRedirectTarget("/admin")).toBe("/admin");
    expect(sanitizeRedirectTarget("/staff?view=pending#slot-1")).toBe(
      "/staff?view=pending#slot-1",
    );
    expect(sanitizeRedirectTarget("//evil.example.com")).toBeNull();
    expect(sanitizeRedirectTarget("/\\evil.example.com")).toBeNull();
    expect(sanitizeRedirectTarget("https://evil.example.com/admin")).toBeNull();
    expect(sanitizeRedirectTarget("javascript:alert(1)")).toBeNull();
    expect(sanitizeRedirectTarget("/login")).toBeNull();
    expect(sanitizeRedirectTarget("/register?next=/admin")).toBeNull();
    expect(sanitizeRedirectTarget("/admin\r\n")).toBeNull();
    expect(sanitizeRedirectTarget("/admin\r\nevil")).toBeNull();

    expect(
      readSafeRedirectFromState({
        from: {
          pathname: "/services/svc-1",
          search: "?slot=2",
          hash: "#times",
        },
      }),
    ).toBe("/services/svc-1?slot=2#times");
    expect(
      readSafeRedirectFromState({ from: { pathname: "//evil.example.com" } }),
    ).toBeNull();
  });

  it("checks permissions fail-closed and resolves home routes by permissions/role", () => {
    expect(
      hasAllPermissions(ROLE_PERMISSIONS.CUSTOMER, ["booking:read_own"]),
    ).toBe(true);
    expect(
      hasAllPermissions(ROLE_PERMISSIONS.STAFF, [
        "booking:read_all",
        "user:manage",
      ]),
    ).toBe(false);
    expect(hasAllPermissions(undefined, ["service:read"])).toBe(false);

    expect(hasPermission(ROLE_PERMISSIONS.STAFF, "service:manage")).toBe(true);
    expect(hasPermission(ROLE_PERMISSIONS.STAFF, "user:manage")).toBe(false);
    expect(hasPermission(undefined, "service:read")).toBe(false);

    expect(
      hasAnyPermission(
        ["provider:manage"],
        ["service:manage", "provider:manage"],
      ),
    ).toBe(true);
    expect(
      hasAnyPermission(["service:read"], ["service:manage", "provider:manage"]),
    ).toBe(false);
    expect(hasAnyPermission(["service:read"], [])).toBe(true);
    expect(hasAnyPermission(undefined, ["service:manage"])).toBe(false);

    expect(resolveRoleHomePath("ADMIN", ROLE_PERMISSIONS.ADMIN)).toBe("/admin");
    expect(resolveRoleHomePath("STAFF", ROLE_PERMISSIONS.STAFF)).toBe("/staff");
    expect(resolveRoleHomePath("CUSTOMER", ROLE_PERMISSIONS.CUSTOMER)).toBe(
      "/customer",
    );
    expect(resolveRoleHomePath("CUSTOMER", ["user:manage"])).toBe("/admin");
  });
});
