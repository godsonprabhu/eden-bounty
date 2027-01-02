import "server-only";

type AlertIncident = {
  title: string;
  description: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM";
  source: string;
  fingerprint: string;
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}

/** Sends a minimal security alert. Never includes raw provider logs, IPs or credentials. */
export async function sendMonitorAlert(incident: AlertIncident): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const recipient = process.env.SECURITY_MONITOR_ALERT_EMAIL?.trim();
  if (!apiKey || !recipient) return false;

  const fromValue = (process.env.RESEND_FROM_EMAIL || process.env.EMAIL_FROM || "info@edenbounty.org").trim();
  const from = fromValue.includes("<") ? fromValue : `EDEN BOUNTY Security <${fromValue}>`;
  const endpoint = process.env.RESEND_API_URL?.trim() || "https://api.resend.com/emails";
  const subject = `[${incident.severity}] EDEN BOUNTY security incident: ${incident.title}`;
  const text = [
    "EDEN BOUNTY SECURITY MONITOR",
    "",
    `Severity: ${incident.severity}`,
    `Source: ${incident.source}`,
    `Incident: ${incident.title}`,
    "",
    incident.description,
    "",
    `Fingerprint: ${incident.fingerprint}`,
    "",
    "Review the authenticated Security Monitoring incident register.",
  ].join("\n");
  const html = `<!doctype html><html><body><h2>EDEN BOUNTY Security Monitor</h2><p><strong>Severity:</strong> ${escapeHtml(incident.severity)}</p><p><strong>Source:</strong> ${escapeHtml(incident.source)}</p><h3>${escapeHtml(incident.title)}</h3><p>${escapeHtml(incident.description)}</p><p><small>Fingerprint: ${escapeHtml(incident.fingerprint)}</small></p><p>Review the authenticated Security Monitoring incident register.</p></body></html>`;

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [recipient], subject, text, html }),
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    const result: unknown = await response.json().catch(() => null);
    return response.ok && !!result && typeof result === "object" && "id" in result && typeof result.id === "string";
  } catch (error) {
    console.error("Security monitor alert delivery failed.", { error: error instanceof Error ? error.name : "unknown" });
    return false;
  }
}
