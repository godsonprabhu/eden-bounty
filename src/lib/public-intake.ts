import crypto from "crypto";
import { SITE_URL } from "@/config/site-url";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const rateWindowSeconds = 60;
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

  if (process.env.NODE_ENV !== "production" || process.env.CI === "true") {
    allowed.add("http://localhost:3000");
    allowed.add("http://127.0.0.1:3000");
    allowed.add("http://localhost:3001");
    allowed.add("http://127.0.0.1:3001");
  }

  if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL) {
    const previewOrigin = normalizeOrigin(`https://${process.env.VERCEL_URL}`);
    if (previewOrigin) allowed.add(previewOrigin);
  }

  return allowed.has(normalized);
}

/**
 * Production Supabase deployments use a Postgres-backed atomic rolling-window
 * counter shared by every Vercel instance. Legacy/non-Supabase deployments keep
 * the in-process fallback because their persistence path is the legacy backend.
 * A database failure fails closed in Supabase mode rather than silently
 * reverting to per-instance protection.
 */
export async function checkPublicRateLimit(ip: string, scope: "contact" | "rfq" | "chat-message" | "chat-conversation"): Promise<boolean> {
  if (process.env.NEXT_PUBLIC_USE_SUPABASE_AUTH === "true") {
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!serviceKey) {
      console.error("Shared public intake rate limiter unavailable: service key is not configured");
      return false;
    }
    const clientKey = crypto.createHmac("sha256", serviceKey).update(ip.trim()).digest("hex");
    try {
      const admin = createSupabaseAdminClient();
      const { data, error } = await admin.rpc("consume_public_intake_rate_limit", {
        p_scope: scope,
        p_client_key: clientKey,
        p_limit: maxRequestsPerWindow,
        p_window_seconds: rateWindowSeconds,
      });
      if (error || typeof data !== "boolean") {
        console.error("Shared public intake rate limiter unavailable", error?.code ?? "invalid_response");
        return false;
      }
      return data;
    } catch {
      console.error("Shared public intake rate limiter unavailable: Supabase client initialization failed");
      return false;
    }
  }

  const now = Date.now();
  const key = `${scope}:${ip}`;
  const hits = (ipHits.get(key) ?? []).filter((t) => now - t < rateWindowSeconds * 1000);
  if (hits.length >= maxRequestsPerWindow) {
    ipHits.set(key, hits);
    return false;
  }
  hits.push(now);
  ipHits.set(key, hits);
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
    console.error("Public enquiry notification unavailable: Resend is not configured for this environment.");
    return false;
  }

  const endpoint = process.env.RESEND_API_URL?.trim() || "https://api.resend.com/emails";
  const fromAddress = (process.env.RESEND_FROM_EMAIL || process.env.EMAIL_FROM || "info@edenbounty.org").trim();
  const from = fromAddress.includes("<") ? fromAddress : `EDEN BOUNTY <${fromAddress}>`;

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [stripHeaderInjection(to)],
        subject: stripHeaderInjection(subject),
        text,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });
    const payload: unknown = await res.json().catch(() => null);
    if (!res.ok || !payload || typeof payload !== "object" || !("id" in payload) || typeof payload.id !== "string") {
      const providerError = payload && typeof payload === "object" && "name" in payload
        ? String(payload.name).slice(0, 100)
        : "unclassified_provider_error";
      console.error("Resend rejected a public enquiry notification.", {
        status: res.status,
        providerError,
      });
      return false;
    }
    return true;
  } catch (error) {
    console.error("Public enquiry notification request failed.", {
      error: error instanceof Error ? error.name : "unknown",
    });
    return false;
  }
}
