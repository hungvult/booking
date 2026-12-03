/** Mask embedded URI credentials (e.g., //user:pass@host -> //***@host). */
export function redactUriCredentials(text: string): string {
  return text
    .replace(
      /(^|[?&\s;,'"(])(password|pwd)=("[^"]*"|'[^']*'|[^&\s#;'"`)\]}]+)/gi,
      "$1$2=***",
    )
    .replace(/\/\/[^@\s/?#]+@/g, "//***@");
}

/** Format an unknown error into a credential-redacted diagnostic string. */
export function formatSanitizedError(
  error: unknown,
  includeStack = false,
): string {
  const raw =
    error instanceof Error
      ? includeStack
        ? (error.stack ?? error.message)
        : error.message
      : String(error);
  return redactUriCredentials(raw);
}
