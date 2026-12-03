import axios, { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it } from "vitest";
import { extractApiError } from "./errors";

function makeAxiosError(
  status: number,
  data: unknown,
  code?: string,
): AxiosError {
  return new AxiosError(
    "Request failed",
    code ?? "ERR_BAD_REQUEST",
    { headers: new AxiosHeaders() },
    {},
    {
      status,
      statusText: "Error",
      headers: new AxiosHeaders(),
      config: { headers: new AxiosHeaders() },
      data,
    },
  );
}

describe("extractApiError", () => {
  it("extracts Spec 4.4 error code, message, statusCode, and details array", () => {
    const error = makeAxiosError(400, {
      statusCode: 400,
      error: "Bad Request",
      code: "BAD_REQUEST",
      message: "Validation failed",
      details: [
        "password must be longer than or equal to 8 characters",
        42,
        "   ",
        "fullName must be longer than or equal to 2 characters",
      ],
      timestamp: "2026-12-03T10:00:00.000Z",
      path: "/api/v1/auth/register",
    });

    expect(extractApiError(error)).toEqual({
      statusCode: 400,
      code: "BAD_REQUEST",
      message: "Validation failed",
      details: [
        "password must be longer than or equal to 8 characters",
        "fullName must be longer than or equal to 2 characters",
      ],
    });
  });

  it("extracts auth conflict and unauthorized Spec 4.4 payloads", () => {
    const unauthorized = makeAxiosError(401, {
      statusCode: 401,
      error: "Unauthorized",
      code: "INVALID_CREDENTIALS",
      message: "Invalid email or password",
      details: [],
    });

    expect(extractApiError(unauthorized)).toEqual({
      statusCode: 401,
      code: "INVALID_CREDENTIALS",
      message: "Invalid email or password",
      details: [],
    });
  });

  it("maps Axios timeout and network failures without exposing raw stack traces", () => {
    const timeoutError = new AxiosError(
      "timeout of 15000ms exceeded",
      "ECONNABORTED",
    );
    expect(extractApiError(timeoutError)).toEqual({
      statusCode: null,
      code: "REQUEST_TIMEOUT",
      message: "The request timed out. Please try again.",
      details: [],
    });

    const networkError = new AxiosError("Network Error", "ERR_NETWORK");
    expect(extractApiError(networkError)).toEqual({
      statusCode: null,
      code: "NETWORK_ERROR",
      message: "Unable to connect to the booking service. Please try again.",
      details: [],
    });

    expect(axios.isAxiosError(networkError)).toBe(true);
  });

  it("handles generic Errors and already-normalized ApiErrorInfo objects", () => {
    expect(extractApiError(new Error("Custom error"))).toEqual({
      statusCode: null,
      code: "UNEXPECTED_ERROR",
      message: "Custom error",
      details: [],
    });

    expect(
      extractApiError({
        statusCode: 409,
        code: "EMAIL_ALREADY_EXISTS",
        message: "Email already exists",
        details: [],
      }),
    ).toEqual({
      statusCode: 409,
      code: "EMAIL_ALREADY_EXISTS",
      message: "Email already exists",
      details: [],
    });
  });
});
