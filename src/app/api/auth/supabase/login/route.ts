import { createPrivateKey, createPublicKey, constants, privateDecrypt, createDecipheriv } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createHmac } from "node:crypto";

export const runtime = "nodejs";
const AUTH_RESPONSE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
  Expires: "0",
};
const authJson = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: AUTH_RESPONSE_HEADERS });

function getPrivateKey() {
  const pem = process.env.AUTH_ENCRYPTION_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!pem) throw new Error("Authentication encryption is not configured.");
  return createPrivateKey(pem);
}

function getKeyId() {
  return process.env.AUTH_ENCRYPTION_KEY_ID || "primary";
}


async function recordSecurityEvent(
  eventType: "SIGN_IN_SUCCEEDED" | "SIGN_IN_FAILED" | "SIGN_IN_DENIED",
  request: Request,
  details: { email?: string; userId?: string; role?: string; reason?: string } = {},
) {
  try {
    const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
    const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const sourceIpHash = forwarded && secret
      ? createHmac("sha256", secret).update(forwarded).digest("hex")
      : null;
    const admin = createSupabaseAdminClient();
    await admin.from("security_monitor_events").insert({
      event_type: eventType,
      actor_id: details.userId ?? null,
      actor_email: details.email ?? null,
      role: details.role ?? null,
      source_ip_hash: sourceIpHash,
      metadata: details.reason ? { reason: details.reason } : {},
    });

    // Correlate repeated failed attempts from the same hashed source. Never
    // persist raw IP addresses, credentials, request bodies, or session tokens.
    if (eventType === "SIGN_IN_FAILED" && sourceIpHash) {
      const windowStart = new Date(Date.now() - 15 * 60 * 1000).toISOString();
      const { count } = await admin
        .from("security_monitor_events")
        .select("id", { count: "exact", head: true })
        .eq("event_type", "SIGN_IN_FAILED")
        .eq("source_ip_hash", sourceIpHash)
        .gte("occurred_at", windowStart);

      if ((count ?? 0) >= 8) {
        const fingerprint = `auth:repeated-failures:${sourceIpHash}`;
        await admin.from("security_monitor_incidents").upsert({
          fingerprint,
          title: "Repeated failed sign-in attempts",
          description: "Eight or more failed sign-in attempts were recorded from the same privacy-preserving source identifier within 15 minutes. Review authentication logs and determine whether this is malicious activity or a legitimate user issue.",
          severity: "HIGH",
          status: "OPEN",
          source: "authentication",
          last_seen_at: new Date().toISOString(),
        }, { onConflict: "fingerprint", ignoreDuplicates: false });
      }

      // Password spraying can target several accounts from one source while
      // keeping per-account failure counts low. Detect distinct attempted
      // identities without retaining raw source addresses.
      const { data: recentFailures } = await admin
        .from("security_monitor_events")
        .select("actor_email")
        .eq("event_type", "SIGN_IN_FAILED")
        .eq("source_ip_hash", sourceIpHash)
        .gte("occurred_at", windowStart)
        .limit(100);
      const distinctAccounts = new Set(
        (recentFailures ?? [])
          .map((event) => typeof event.actor_email === "string" ? event.actor_email.toLowerCase() : "")
          .filter(Boolean),
      );
      if (distinctAccounts.size >= 4) {
        const fingerprint = `auth:multi-account-failures:${sourceIpHash}`;
        await admin.from("security_monitor_incidents").upsert({
          fingerprint,
          title: "Possible password-spraying activity",
          description: "Failed sign-in attempts targeted four or more distinct account identities from the same privacy-preserving source identifier within 15 minutes. Review provider authentication logs and source context before classifying this as malicious.",
          severity: "HIGH",
          status: "OPEN",
          source: "authentication",
          last_seen_at: new Date().toISOString(),
          metadata: { distinct_accounts_observed: distinctAccounts.size, window_minutes: 15 },
        }, { onConflict: "fingerprint", ignoreDuplicates: false });
      }
    }

    // Detect repeated account-level authorization denials separately from
    // password failures. This catches inactive/invalid-role account access
    // attempts without treating ordinary incorrect passwords as account abuse.
    if (eventType === "SIGN_IN_DENIED" && details.userId) {
      const windowStart = new Date(Date.now() - 30 * 60 * 1000).toISOString();
      const { count } = await admin
        .from("security_monitor_events")
        .select("id", { count: "exact", head: true })
        .eq("event_type", "SIGN_IN_DENIED")
        .eq("actor_id", details.userId)
        .gte("occurred_at", windowStart);

      if ((count ?? 0) >= 5) {
        const fingerprint = `auth:repeated-account-denials:${details.userId}`;
        await admin.from("security_monitor_incidents").upsert({
          fingerprint,
          title: "Repeated account access denials",
          description: "Five or more authorization denials were recorded for the same account within 30 minutes. Review account status, role assignments and authentication audit events.",
          severity: "MEDIUM",
          status: "OPEN",
          source: "authorization",
          last_seen_at: new Date().toISOString(),
          metadata: { role: details.role ?? null, reason: details.reason ?? null },
        }, { onConflict: "fingerprint", ignoreDuplicates: false });
      }
    }
  } catch {
    // Monitoring failures must never change the authentication response.
  }
}

export async function GET() {
  try {
    const publicKey = createPublicKey(getPrivateKey()).export({
      type: "spki",
      format: "pem",
    }).toString();
    return authJson({ publicKey, keyId: getKeyId() });
  } catch {
    return authJson({ error: "Secure login is temporarily unavailable." }, 503);
  }
}

export async function POST(request: Request) {
  if (process.env.NEXT_PUBLIC_USE_SUPABASE_AUTH !== "true") {
    return authJson({ error: "Supabase Auth is not enabled in this environment." }, 503);
  }

  try {
    const body = await request.json();
    const encryptedKey = typeof body?.encryptedKey === "string" ? body.encryptedKey : "";
    const iv = typeof body?.iv === "string" ? body.iv : "";
    const ciphertext = typeof body?.ciphertext === "string" ? body.ciphertext : "";
    const keyId = typeof body?.keyId === "string" ? body.keyId : "";

    if (!encryptedKey || !iv || !ciphertext || !keyId) {
      return authJson({ error: "Encrypted credentials are required." }, 400);
    }
    const isBase64 = (value: string) => /^[A-Za-z0-9+/]+={0,2}$/.test(value);
    if (keyId !== getKeyId() || encryptedKey.length > 1024 ||
        iv.length !== 16 || ciphertext.length > 4096 ||
        !isBase64(encryptedKey) || !isBase64(iv) || !isBase64(ciphertext)) {
      return authJson({ error: "Invalid secure login request." }, 400);
    }

    let password = "";
    let email = "";
    try {
      const rawAesKey = privateDecrypt({
        key: getPrivateKey(),
        padding: constants.RSA_PKCS1_OAEP_PADDING,
        oaepHash: "sha256",
      }, Buffer.from(encryptedKey, "base64"));
      if (rawAesKey.length !== 32) throw new Error("Invalid encryption key");
      const ivBytes = Buffer.from(iv, "base64");
      const encryptedBytes = Buffer.from(ciphertext, "base64");
      if (ivBytes.length !== 12 || encryptedBytes.length <= 16) throw new Error("Invalid encrypted payload");
      const authTag = encryptedBytes.subarray(encryptedBytes.length - 16);
      const encryptedBody = encryptedBytes.subarray(0, encryptedBytes.length - 16);
      const decipher = createDecipheriv("aes-256-gcm", rawAesKey, ivBytes);
      decipher.setAuthTag(authTag);
      const decrypted = Buffer.concat([decipher.update(encryptedBody), decipher.final()]);
      rawAesKey.fill(0);
      const credentials = JSON.parse(decrypted.toString("utf8"));
      if (typeof credentials?.email !== "string" || typeof credentials?.password !== "string" ||
          credentials.email.length > 320 || !credentials.email.trim() ||
          credentials.password.length < 1 || credentials.password.length > 256) {
        throw new Error("Invalid credential payload");
      }
      email = credentials.email.trim().toLowerCase();
      password = credentials.password;
    } catch {
      return authJson({ error: "Invalid email or password." }, 401);
    }

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    const attemptedEmail = email;
    password = "";
    email = "";

    if (error || !data.user) {
      await recordSecurityEvent("SIGN_IN_FAILED", request, { email: attemptedEmail });
      return authJson({ error: "Invalid email or password." }, 401);
    }

    const role = data.user.app_metadata?.role as string | undefined;
    const allowedRoles = ["ADMIN", "SUPER_ADMIN", "CUSTOMER", "INVESTOR"];
    if (!role || !allowedRoles.includes(role)) {
      await supabase.auth.signOut();
      await recordSecurityEvent("SIGN_IN_DENIED", request, { email: data.user.email, userId: data.user.id, reason: "invalid_role" });
      return authJson({ error: "This account does not have a valid portal role." }, 403);
    }

    if (role === "CUSTOMER" || role === "INVESTOR") {
      const { data: profile, error: profileError } = await supabase
        .from("portal_users").select("id,role,is_active,archived_at")
        .eq("id", data.user.id).maybeSingle();
      if (profileError || !profile || profile.role !== role || !profile.is_active || profile.archived_at) {
        await supabase.auth.signOut();
        await recordSecurityEvent("SIGN_IN_DENIED", request, { email: data.user.email, userId: data.user.id, role, reason: "inactive_portal_account" });
        return authJson({ error: "This portal account is inactive or unavailable." }, 403);
      }
    } else {
      const { data: adminProfile, error: adminError } = await supabase
        .from("admin_users").select("id,is_active").eq("id", data.user.id).maybeSingle();
      if (adminError || !adminProfile || !adminProfile.is_active) {
        await supabase.auth.signOut();
        await recordSecurityEvent("SIGN_IN_DENIED", request, { email: data.user.email, userId: data.user.id, role, reason: "inactive_admin_account" });
        return authJson({ error: "This administrator account is inactive or unavailable." }, 403);
      }
    }

    const redirectTo =
      role === "ADMIN" || role === "SUPER_ADMIN" ? "/admin" :
      role === "INVESTOR" ? "/investors/portal" : "/account";

    await recordSecurityEvent("SIGN_IN_SUCCEEDED", request, { email: data.user.email, userId: data.user.id, role });

    // Record session creation using a keyed fingerprint only. Session tokens
    // themselves are never written to the monitoring database.
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
      const sessionFingerprint = serviceKey && sessionData.session?.access_token
        ? createHmac("sha256", serviceKey).update(sessionData.session.access_token).digest("hex")
        : null;
      const admin = createSupabaseAdminClient();
      await admin.from("security_monitor_events").insert({
        event_type: "SESSION_CREATED",
        actor_id: data.user.id,
        actor_email: data.user.email ?? null,
        role,
        session_fingerprint: sessionFingerprint,
        metadata: { expires_at: sessionData.session?.expires_at ?? null },
      });
    } catch {
      // Session telemetry must not change a successful login response.
    }

    return authJson({ success: true, user: { id: data.user.id, email: data.user.email, role }, redirectTo });
  } catch {
    return authJson({ error: "Authentication request failed." }, 500);
  }
}
