import crypto from "crypto";
import { SITE_URL } from "@/config/site-url";

const rateWindowMs = 60_000;
const maxRequestsPerWindow = 10;
const ipHits = new Map<string, number[]>();

const normalizeOrigin = (value: string): string | null => {
  try {
    const parsed = new URL(value);
    if (
      !["http:", "https:"].includes(parsed.protocol) ||
      parsed.username ||
      parsed.password ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash
    ) return null;
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
};

/**
 * Mirrors the FastAPI state-changing request origin policy.
 * Requests without Origin/Referer remain usable by server-to-server clients.
 */
export function isAllowedPublicIntakeOrigin(headers: Headers): boolean {
  const originHeader = headers.get("origin");
  const refererHeader = headers.get("referer");
  if (originHeader === null && refererHeader === null) return true;

  const candidate = originHeader !== null
    ? originHeader.trim()
    : (() => {
        try {
          return new URL(refererHeader!.trim()).origin;
        } catch {
          return "";
        }
      })();
  const normalized = normalizeOrigin(candidate);
  if (!normalized) return false;

  const parseConfiguredOrigins = (raw: string | undefined): string[] => {
    if (!raw?.trim()) return [];
    const value = raw.trim();
    // Backend/E2E configuration supports both JSON arrays and comma-separated origins.
    if (value.startsWith("[")) {
      try {
        const parsed: unknown = JSON.parse(value);
        return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
      } catch {
        return [];
      }
    }
    return value.split(",");
  };

  const configured = [
    SITE_URL,
    process.env.PUBLIC_SITE_URL || "",
    ...parseConfiguredOrigins(process.env.ALLOWED_ORIGINS),
    ...parseConfiguredOrigins(process.env.CORS_ORIGINS),
    ...(process.env.PREVIEW_ORIGIN ? [process.env.PREVIEW_ORIGIN] : []),
  ];
  const allowed = new Set(configured.map((value) => normalizeOrigin(value.trim())).filter(Boolean));

  // Local origins are accepted only in local development or the disposable CI stack.
  if (process.env.NODE_ENV !== "production" || process.env.CI === "true") {
    allowed.add("http://localhost:3000");
    allowed.add("http://127.0.0.1:3000");
    allowed.add("http://localhost:3001");
    allowed.add("http://127.0.0.1:3001");
  }

  // Vercel preview deployments are accepted only for their exact assigned hostname.
  if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL) {
    const previewOrigin = normalizeOrigin(`https://${process.env.VERCEL_URL}`);
    if (previewOrigin) allowed.add(previewOrigin);
  }

  return allowed.has(normalized);
}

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
  return value.replace(/[\\r\\n]+/g, " ").trim();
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
