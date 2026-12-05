import { applyDecorators } from "@nestjs/common";
import { IsISO8601, Matches } from "class-validator";

const ISO_TIMESTAMP_WITH_TIMEZONE_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

/** Enforces strict ISO-8601 date-time with `T` separator and explicit `Z` or `±HH:MM` offset. */
export function IsExplicitTimezoneIso8601(): PropertyDecorator {
  return applyDecorators(
    IsISO8601({ strict: true, strictSeparator: true }),
    Matches(ISO_TIMESTAMP_WITH_TIMEZONE_REGEX, {
      message:
        "$property must be an ISO-8601 timestamp with explicit UTC Z or offset (e.g. YYYY-MM-DDTHH:mm:ss.sssZ)",
    }),
  );
}

/** Trims string values while leaving non-strings intact for class-validator checks. */
export function trimString({ value }: { value: unknown }): unknown {
  return typeof value === "string" ? value.trim() : value;
}

/** Trims optional strings, normalizing blank strings and null to `null` for clearable fields. */
export function trimOptionalNullableString({
  value,
}: {
  value: unknown;
}): unknown {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return value;
}

/** Trims optional search query strings, treating empty/blank strings as omitted (`undefined`). */
export function normalizeOptionalSearch({
  value,
}: {
  value: unknown;
}): unknown {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  return value;
}

/**
 * Parses an integer query parameter strictly (digits only, optional leading minus)
 * while preserving `defaultValue` when omitted (`undefined`).
 */
export function parseQueryInteger(defaultValue: number) {
  return ({ value }: { value: unknown }): unknown => {
    if (value === undefined) {
      return defaultValue;
    }
    return parseStrictInteger(value);
  };
}

/** Parses an optional integer query parameter strictly, preserving `undefined` only when omitted. */
export function parseOptionalQueryInteger({
  value,
}: {
  value: unknown;
}): unknown {
  if (value === undefined) {
    return undefined;
  }
  return parseStrictInteger(value);
}

function parseStrictInteger(value: unknown): unknown {
  if (typeof value === "number") {
    return value;
  }
  if (typeof value === "string" && /^-?\d+$/.test(value)) {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) ? parsed : value;
  }
  return value;
}

/**
 * Parses a strict boolean query parameter (`true` / `false` or `"true"` / `"false"`),
 * passing other inputs through untouched so validation rejects them with `400`.
 */
export function parseQueryBoolean({ value }: { value: unknown }): unknown {
  if (value === undefined || typeof value === "boolean") {
    return value;
  }
  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
  }
  return value;
}
