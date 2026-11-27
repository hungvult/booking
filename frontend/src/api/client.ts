import axios from "axios";
import type { AxiosInstance } from "axios";

export const DEFAULT_API_BASE_URL = "http://localhost:3000/api/v1";

/*
 * Checks for disallowed ASCII characters in an API base URL:
 * - 0x00-0x1F: C0 control chars (e.g., NUL, TAB, LF, CR)
 * - 0x7F: DEL control char
 * - 0x5C: backslash ("\"), which WHATWG URL parsing normalizes to "/"
 */
function hasDisallowedChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f || code === 0x5c) {
      return true;
    }
  }
  return false;
}

function invalidApiBaseUrlError(raw?: string): Error {
  return new Error(`Invalid VITE_API_BASE_URL: "${raw}"`);
}

export function resolveApiBaseUrl(raw?: string): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    return DEFAULT_API_BASE_URL;
  }

  if (hasDisallowedChars(trimmed)) {
    throw invalidApiBaseUrlError(raw);
  }

  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//")) {
      throw invalidApiBaseUrlError(raw);
    }

    let url: URL;
    try {
      url = new URL(trimmed, "https://placeholder.invalid");
    } catch {
      throw invalidApiBaseUrlError(raw);
    }

    if (
      url.origin !== "https://placeholder.invalid" ||
      url.search !== "" ||
      url.hash !== ""
    ) {
      throw invalidApiBaseUrlError(raw);
    }

    return url.pathname.replace(/\/+$/, "") || "/";
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw invalidApiBaseUrlError(raw);
  }

  if (
    (url.protocol !== "http:" && url.protocol !== "https:") ||
    url.username !== "" ||
    url.password !== "" ||
    url.search !== "" ||
    url.hash !== ""
  ) {
    throw invalidApiBaseUrlError(raw);
  }

  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

export const apiClient: AxiosInstance = axios.create({
  baseURL: resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL),
  withCredentials: true,
  timeout: 15_000,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
});
