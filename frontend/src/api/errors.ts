import axios from "axios";

export interface ApiErrorInfo {
  statusCode: number | null;
  code: string;
  message: string;
  details: readonly string[];
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
}

function normalizeDetails(value: unknown): readonly string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const normalized: string[] = [];
  for (const item of value) {
    if (typeof item === "string" && item.trim().length > 0) {
      normalized.push(item.trim());
    }
  }
  return normalized;
}

function isApiErrorInfo(value: unknown): value is ApiErrorInfo {
  if (!isPlainRecord(value)) {
    return false;
  }

  const hasValidStatus =
    value.statusCode === null ||
    (typeof value.statusCode === "number" && Number.isFinite(value.statusCode));

  return (
    hasValidStatus &&
    typeof value.code === "string" &&
    typeof value.message === "string" &&
    Array.isArray(value.details)
  );
}

/** Normalizes Axios / Spec §4.4 responses and network failures into safe UI feedback. */
export function extractApiError(error: unknown): ApiErrorInfo {
  if (isApiErrorInfo(error)) {
    return {
      statusCode: error.statusCode,
      code: error.code,
      message: error.message,
      details: normalizeDetails(error.details),
    };
  }

  if (axios.isAxiosError(error)) {
    if (error.response) {
      const payload = error.response.data;
      const statusCode =
        isPlainRecord(payload) &&
        typeof payload.statusCode === "number" &&
        Number.isFinite(payload.statusCode)
          ? payload.statusCode
          : error.response.status;

      if (isPlainRecord(payload)) {
        return {
          statusCode,
          code: nonEmptyString(payload.code) ?? "REQUEST_FAILED",
          message:
            nonEmptyString(payload.message) ??
            "Request failed. Please try again.",
          details: normalizeDetails(payload.details),
        };
      }

      return {
        statusCode,
        code: "REQUEST_FAILED",
        message: "Request failed. Please try again.",
        details: [],
      };
    }

    if (error.code === "ECONNABORTED") {
      return {
        statusCode: null,
        code: "REQUEST_TIMEOUT",
        message: "The request timed out. Please try again.",
        details: [],
      };
    }

    return {
      statusCode: null,
      code: "NETWORK_ERROR",
      message: "Unable to connect to the booking service. Please try again.",
      details: [],
    };
  }

  if (error instanceof Error) {
    return {
      statusCode: null,
      code: "UNEXPECTED_ERROR",
      message: nonEmptyString(error.message) ?? "An unexpected error occurred.",
      details: [],
    };
  }

  return {
    statusCode: null,
    code: "UNEXPECTED_ERROR",
    message: "An unexpected error occurred.",
    details: [],
  };
}
