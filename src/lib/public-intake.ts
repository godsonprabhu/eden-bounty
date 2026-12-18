import crypto from "crypto";

const rateWindowMs = 60_000;
const maxRequestsPerWindow = 10;
const ipHits = new Map<string, number[]>();

export function checkPublicRateLimit(ip: string): boolean {
  const now = Date.now();
  const hits = (ipHits.get(ip) ?? []).filter((t) => now - t < rateWindowMs);
  if (hits.length >= maxRequestsPerWindow) {
    ipHits.set(ip, hits);
    return false;
  }
  hits.push(now);
  ipHits.set(ip, hits);
  return true;
}

export function stripHeaderInjection(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

export function generateReferenceNumber(prefix: "EB-RFQ" | "EB-CNT"): string {
  const d = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const hex = crypto.randomBytes(8).toString("hex").toUpperCase();
  return `${prefix}-${d}-${hex}`;
}

export async function sendResendNotification(to: string, subject: string, text: string): Promise<boolean> {
  const apiKey = (process.env.RESEND_API_KEY || "").trim();
  if (!apiKey || process.env.NODE_ENV !== "production") {
    return false;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "EDEN BOUNTY <info@edenbounty.org>",
        to: [stripHeaderInjection(to)],
        subject: stripHeaderInjection(subject),
        text,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
