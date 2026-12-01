import { STATUS_CODES } from "node:http";
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { formatSanitizedError } from "../utils/error.util";

export interface ErrorPayloadInput {
  code?: string;
  message?: string | string[];
  error?: string;
  details?: unknown[];
}

export interface StandardErrorResponse {
  statusCode: number;
  error: string;
  code: string;
  message: string;
  details: unknown[];
  timestamp: string;
  path: string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0
    ? value
    : undefined;
}

function toUpperSnakeCode(phrase: string): string {
  const normalized = phrase
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return normalized || "ERROR";
}

function extractRequestPath(request: Request): string {
  const rawUrl = request.originalUrl || request.url || "/";
  return rawUrl.split("?")[0] || "/";
}

function resolveMessageAndDetails(
  payload: Record<string, unknown>,
  fallbackMessage: string,
): { message: string; details: unknown[] } {
  const explicitDetails = Array.isArray(payload.details)
    ? payload.details
    : undefined;

  if (Array.isArray(payload.message)) {
    return {
      message: "Validation failed",
      details: explicitDetails ?? payload.message,
    };
  }

  return {
    message: nonEmptyString(payload.message) ?? fallbackMessage,
    details: explicitDetails ?? [],
  };
}

/** Global HTTP exception filter normalizing all error responses to Spec §4.4. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== "http") {
      return;
    }

    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const path = extractRequestPath(request);

    if (response.headersSent) {
      this.logger.warn(`Headers already sent for failed request on ${path}`);
      return;
    }

    const body = this.buildErrorBody(exception, path);
    response.status(body.statusCode).json(body);
  }

  private buildErrorBody(
    exception: unknown,
    path: string,
  ): StandardErrorResponse {
    const timestamp = new Date().toISOString();

    if (!(exception instanceof HttpException)) {
      this.logger.error(
        `Unhandled exception on ${path}: ${formatSanitizedError(exception, true)}`,
      );
      return {
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        error:
          STATUS_CODES[HttpStatus.INTERNAL_SERVER_ERROR] ??
          "Internal Server Error",
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal server error",
        details: [],
        timestamp,
        path,
      };
    }

    const statusCode = exception.getStatus();
    const fallbackError = STATUS_CODES[statusCode] ?? "Error";
    const rawResponse = exception.getResponse();
    const hasExplicitCode =
      isPlainObject(rawResponse) && Boolean(nonEmptyString(rawResponse.code));

    if (statusCode >= HttpStatus.INTERNAL_SERVER_ERROR && !hasExplicitCode) {
      const causeSummary =
        "cause" in exception && exception.cause !== undefined
          ? `; cause: ${formatSanitizedError(exception.cause, true)}`
          : "";
      this.logger.error(
        `Unhandled HTTP ${statusCode} on ${path}: ${formatSanitizedError(exception, true)}${causeSummary}`,
      );
      return {
        statusCode,
        error: fallbackError,
        code: toUpperSnakeCode(fallbackError),
        message: "Internal server error",
        details: [],
        timestamp,
        path,
      };
    }

    if (typeof rawResponse === "string") {
      return {
        statusCode,
        error: fallbackError,
        code: toUpperSnakeCode(fallbackError),
        message: nonEmptyString(rawResponse) ?? fallbackError,
        details: [],
        timestamp,
        path,
      };
    }

    if (isPlainObject(rawResponse)) {
      const error = nonEmptyString(rawResponse.error) ?? fallbackError;
      const code = nonEmptyString(rawResponse.code) ?? toUpperSnakeCode(error);
      const { message, details } = resolveMessageAndDetails(
        rawResponse,
        fallbackError,
      );

      return {
        statusCode,
        error,
        code,
        message,
        details,
        timestamp,
        path,
      };
    }

    return {
      statusCode,
      error: fallbackError,
      code: toUpperSnakeCode(fallbackError),
      message: fallbackError,
      details: [],
      timestamp,
      path,
    };
  }
}
