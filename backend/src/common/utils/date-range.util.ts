import { BadRequestException } from "@nestjs/common";

export interface UtcDateRange {
  fromDate?: Date;
  toDate?: Date;
}

/** Parses an ISO-8601 timestamp string into a UTC `Date`, throwing `400 INVALID_TIMESTAMP` if unparseable. */
export function parseIsoTimestamp(raw: string, fieldName: string): Date {
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException({
      code: "INVALID_TIMESTAMP",
      message: `${fieldName} must be a valid ISO-8601 timestamp`,
    });
  }
  return parsed;
}

/**
 * Parses optional `from` / `to` ISO-8601 timestamps and validates `from <= to`,
 * throwing `400 INVALID_TIME_RANGE` when inverted.
 */
export function resolveUtcDateRange(from?: string, to?: string): UtcDateRange {
  const fromDate =
    from !== undefined ? parseIsoTimestamp(from, "from") : undefined;
  const toDate = to !== undefined ? parseIsoTimestamp(to, "to") : undefined;

  if (fromDate && toDate && fromDate > toDate) {
    throw new BadRequestException({
      code: "INVALID_TIME_RANGE",
      message: "from timestamp must be before or equal to to timestamp",
    });
  }

  return { fromDate, toDate };
}
