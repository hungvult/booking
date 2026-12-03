/**
 * Parses an integer query parameter strictly (digits only, optional leading minus)
 * while preserving `defaultValue` when the query parameter is omitted (`undefined`).
 */
export function parseQueryInteger(defaultValue: number) {
  return ({ value }: { value: unknown }): unknown => {
    if (value === undefined) {
      return defaultValue;
    }
    if (typeof value === "number") {
      return value;
    }
    if (typeof value === "string" && /^-?\d+$/.test(value)) {
      const parsed = Number(value);
      return Number.isSafeInteger(parsed) ? parsed : value;
    }
    return value;
  };
}

/**
 * Parses a strict boolean query parameter (`true` / `false` or `"true"` / `"false"`),
 * passing non-matching values through unchanged so validation rejects them with `400`.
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
