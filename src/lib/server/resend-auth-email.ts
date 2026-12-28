import "server-only";

type AuthEmailKind = "invite" | "recovery" | "admin-created";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}

function sender(): string {
  const value = (process.env.RESEND_FROM_EMAIL || process.env.EMAIL_FROM || "info@edenbounty.org").trim();
  return value.includes("<") ? value : `EDEN BOUNTY <${value}>`;
}

/** Sends transactional authentication mail through the existing Resend account. */
export async function sendAuthEmail(input: {
  to: string;
  name?: string;
  link: string;
  kind: AuthEmailKind;
}): Promise<boolean> {
  // Read runtime configuration at request time. A module-level constant can be
  // substituted during next build and silently ignore the deployment/runtime URL.
  const endpoint = process.env.RESEND_API_URL?.trim() || "https://api.resend.com/emails";
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey || !input.to || !/^https:\/\//i.test(input.link)) {
    console.error("Auth email unavailable: missing Resend configuration or invalid action-link origin.");
    return false;
  }

  const name = escapeHtml(input.name?.trim() || "there");
  const link = escapeHtml(input.link);
  const config = input.kind === "recovery"
    ? { subject: "EDEN BOUNTY — Reset your password", heading: "Password reset request", intro: "Use the secure link below to reset your EDEN BOUNTY account password.", action: "Reset password" }
    : input.kind === "admin-created"
      ? { subject: "EDEN BOUNTY — Administrator account created", heading: "Your administrator account is ready", intro: "An administrator account has been created for you. Use the secure link below to set or confirm your password and access the console.", action: "Set account password" }
      : { subject: "EDEN BOUNTY — Your portal invitation", heading: "You are invited to EDEN BOUNTY", intro: "Your portal account has been created. Use the secure link below to activate your account and set your password.", action: "Accept invitation" };

  const text = `Hello ${input.name?.trim() || "there"},\n\n${config.intro}\n\n${input.link}\n\nIf you did not expect this email, you can ignore it. Do not forward or share this link.\n\nEDEN BOUNTY\n`;
  const html = `<!doctype html><html><body style="margin:0;background:#f4f5f7;padding:32px;font-family:Arial,sans-serif;color:#17202a"><main style="max-width:560px;margin:auto;background:#fff;padding:32px;border:1px solid #e5e7eb"><p style="letter-spacing:3px;color:#9a6b22;font-size:12px">EDEN BOUNTY</p><h1 style="font-size:22px">${config.heading}</h1><p>Hello ${name},</p><p>${config.intro}</p><p style="margin:28px 0"><a href="${link}" style="background:#c9943d;color:#111;text-decoration:none;padding:13px 22px;display:inline-block;font-weight:bold">${config.action}</a></p><p style="font-size:13px;color:#667085">This is a single-use secure link. If you did not expect this email, ignore it. Do not forward or share the link.</p><p style="font-size:13px;color:#667085">EDEN BOUNTY</p></main></body></html>`;

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: sender(), to: [input.to], subject: config.subject, text, html }),
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    const result: unknown = await response.json().catch(() => null);
    if (!response.ok || !result || typeof result !== "object" || !("id" in result) || typeof result.id !== "string") {
      const providerError = result && typeof result === "object" && "name" in result
        ? String(result.name).slice(0, 100)
        : "unclassified_provider_error";
      console.error("Resend rejected an authentication email.", {
        status: response.status,
        providerError,
      });
      return false;
    }
    return true;
  } catch (error) {
    console.error("Authentication email delivery failed.", { error: error instanceof Error ? error.name : "unknown" });
    return false;
  }
}
