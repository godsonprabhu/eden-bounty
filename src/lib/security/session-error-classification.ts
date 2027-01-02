export type SessionFailureEvent = "SESSION_EXPIRED" | "SESSION_REFRESH_FAILED";

export function classifySessionFailure(error: { code?: unknown; message?: unknown } | null): {
  eventType: SessionFailureEvent;
  reason: string;
} | null {
  if (!error) return null;
  const code = typeof error.code === "string" ? error.code.toLowerCase() : "";
  const message = typeof error.message === "string" ? error.message.toLowerCase() : "";

  if (
    code.includes("expired") ||
    code === "session_expired" ||
    message.includes("jwt expired") ||
    message.includes("token has expired")
  ) {
    return { eventType: "SESSION_EXPIRED", reason: "provider_reported_expiry" };
  }

  const refreshCodes = new Set([
    "refresh_token_not_found",
    "invalid_refresh_token",
    "refresh_token_already_used",
    "session_not_found",
  ]);
  if (
    refreshCodes.has(code) ||
    (message.includes("refresh token") && (
      message.includes("invalid") ||
      message.includes("expired") ||
      message.includes("already used") ||
      message.includes("not found")
    ))
  ) {
    return { eventType: "SESSION_REFRESH_FAILED", reason: "provider_reported_refresh_failure" };
  }
  return null;
}
