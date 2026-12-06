import type {
  AuthRole,
  LoginPayload,
  Permission,
  RegisterPayload,
} from "./authTypes";

export const MAX_EMAIL_LENGTH = 255;
export const MIN_FULL_NAME_LENGTH = 2;
export const MAX_FULL_NAME_LENGTH = 120;
export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_UTF8_BYTES = 72;

export interface LoginFieldErrors {
  email?: string;
  password?: string;
}

export interface RegisterFieldErrors {
  fullName?: string;
  email?: string;
  password?: string;
}

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const utf8Encoder = new TextEncoder();

/** Computes UTF-8 byte length so client password validation matches bcrypt's 72-byte cap. */
export function getUtf8ByteLength(value: string): number {
  return utf8Encoder.encode(value).length;
}

function validateNormalizedEmail(rawEmail: string): string | undefined {
  const email = rawEmail.trim().toLowerCase();
  if (!email) {
    return "Email is required.";
  }
  if (email.length > MAX_EMAIL_LENGTH) {
    return `Email must not exceed ${MAX_EMAIL_LENGTH} characters.`;
  }
  if (!SIMPLE_EMAIL_REGEX.test(email)) {
    return "Enter a valid email address.";
  }
  return undefined;
}

/** Validates login credentials against backend LoginDto constraints. */
export function validateLoginInput(input: LoginPayload): LoginFieldErrors {
  const errors: LoginFieldErrors = {};
  const emailError = validateNormalizedEmail(input.email);
  if (emailError) {
    errors.email = emailError;
  }

  if (input.password.length === 0) {
    errors.password = "Password is required.";
  } else if (getUtf8ByteLength(input.password) > MAX_PASSWORD_UTF8_BYTES) {
    errors.password = `Password must not exceed ${MAX_PASSWORD_UTF8_BYTES} UTF-8 bytes.`;
  }

  return errors;
}

/** Validates registration fields against backend RegisterDto constraints. */
export function validateRegisterInput(
  input: RegisterPayload,
): RegisterFieldErrors {
  const errors: RegisterFieldErrors = {};
  const fullName = input.fullName.trim();

  if (
    fullName.length < MIN_FULL_NAME_LENGTH ||
    fullName.length > MAX_FULL_NAME_LENGTH
  ) {
    errors.fullName = `Full name must be between ${MIN_FULL_NAME_LENGTH} and ${MAX_FULL_NAME_LENGTH} characters.`;
  }

  const emailError = validateNormalizedEmail(input.email);
  if (emailError) {
    errors.email = emailError;
  }

  if (input.password.length < MIN_PASSWORD_LENGTH) {
    errors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  } else if (getUtf8ByteLength(input.password) > MAX_PASSWORD_UTF8_BYTES) {
    errors.password = `Password must not exceed ${MAX_PASSWORD_UTF8_BYTES} UTF-8 bytes.`;
  }

  return errors;
}

function hasControlOrBackslash(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f || code === 0x5c) {
      return true;
    }
  }
  return false;
}

/** Rejects open redirects, protocol-relative paths, and auth loops cleanly. */
export function sanitizeRedirectTarget(target: unknown): string | null {
  if (typeof target !== "string" || hasControlOrBackslash(target)) {
    return null;
  }

  const trimmed = target.trim();
  if (!trimmed || !trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed, "https://booking.invalid");
  } catch {
    return null;
  }

  if (parsed.origin !== "https://booking.invalid") {
    return null;
  }

  const normalized = `${parsed.pathname}${parsed.search}${parsed.hash}`;
  if (
    parsed.pathname === "/login" ||
    parsed.pathname.startsWith("/login/") ||
    parsed.pathname === "/register" ||
    parsed.pathname.startsWith("/register/")
  ) {
    return null;
  }

  return normalized;
}

/** Reads and sanitizes React Router `location.state.from` strings or Location objects safely. */
export function readSafeRedirectFromState(state: unknown): string | null {
  if (typeof state !== "object" || state === null || !("from" in state)) {
    return null;
  }
  const rawFrom = (state as { from?: unknown }).from;
  if (typeof rawFrom === "string") {
    return sanitizeRedirectTarget(rawFrom);
  }
  if (
    typeof rawFrom === "object" &&
    rawFrom !== null &&
    "pathname" in rawFrom &&
    typeof (rawFrom as { pathname?: unknown }).pathname === "string"
  ) {
    const loc = rawFrom as {
      pathname: string;
      search?: unknown;
      hash?: unknown;
    };
    const search = typeof loc.search === "string" ? loc.search : "";
    const hash = typeof loc.hash === "string" ? loc.hash : "";
    return sanitizeRedirectTarget(`${loc.pathname}${search}${hash}`);
  }
  return null;
}

/** Evaluates whether the granted permissions include a single required permission. */
export function hasPermission(
  granted: readonly Permission[] | undefined,
  required: Permission,
): boolean {
  if (!granted) {
    return false;
  }
  return granted.includes(required);
}

/** Evaluates whether the granted permissions satisfy every required permission cleanly. */
export function hasAllPermissions(
  granted: readonly Permission[] | undefined,
  required?: readonly Permission[],
): boolean {
  if (!granted) {
    return false;
  }
  if (!required || required.length === 0) {
    return true;
  }

  const grantedSet = new Set(granted);
  return required.every((permission) => grantedSet.has(permission));
}

/** Evaluates whether the granted permissions satisfy at least one optional permission. */
export function hasAnyPermission(
  granted: readonly Permission[] | undefined,
  anyPermissions?: readonly Permission[],
): boolean {
  if (!granted) {
    return false;
  }
  if (!anyPermissions || anyPermissions.length === 0) {
    return true;
  }

  const grantedSet = new Set(granted);
  return anyPermissions.some((permission) => grantedSet.has(permission));
}

/** Resolves default landing route for an authenticated user by permissions then role. */
export function resolveRoleHomePath(
  role: AuthRole,
  permissions: readonly Permission[],
): "/admin" | "/staff" | "/customer" {
  const granted = new Set(permissions);
  if (granted.has("user:manage") || role === "ADMIN") {
    return "/admin";
  }
  if (
    granted.has("booking:read_all") ||
    granted.has("booking:process") ||
    role === "STAFF"
  ) {
    return "/staff";
  }
  return "/customer";
}
