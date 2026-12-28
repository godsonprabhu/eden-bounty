"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, Loader2, Lock } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { api } from "@/lib/api";
import { AuthAlert, AuthCard, authButtonCls, authInputCls, authLabelCls } from "@/components/site/AuthCard";

declare global {
  interface Window {
    __ebLinkToken?: string;
  }
}

type RecoveryVerification =
  | { kind: "otp"; tokenHash: string; type: "recovery" | "invite" }
  | { kind: "pkce"; code: string };

type State =
  | { kind: "checking" }
  | { kind: "confirm" }
  | { kind: "invalid"; message: string }
  | { kind: "ready" }
  | { kind: "done" };

const POLICY = [
  { test: (p: string) => p.length >= 12, label: "At least 12 characters" },
  { test: (p: string) => /[A-Z]/.test(p) && /[a-z]/.test(p), label: "Upper- and lower-case letters" },
  { test: (p: string) => /[0-9]/.test(p), label: "A number" },
  { test: (p: string) => /[^A-Za-z0-9]/.test(p), label: "A symbol" },
];
const INVALID = "This link is invalid or has expired. Please request a new one.";

export default function ResetPasswordPage() {
  const passwordId = useId();
  const confirmId = useId();
  const [state, setState] = useState<State>({ kind: "checking" });
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handledRef = useRef(false);
  const legacyTokenRef = useRef<string | null>(null);
  const pendingVerificationRef = useRef<RecoveryVerification | null>(null);
  // Recovery OTPs must use an isolated in-memory auth client. Reusing the normal
  // browser client can attach an unrelated existing session to the reset flow.
  const recoveryClientRef = useRef<SupabaseClient | null>(null);

  function getRecoveryClient() {
    if (!recoveryClientRef.current) {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
      if (!url || !key) throw new Error("Supabase browser configuration is missing.");
      recoveryClientRef.current = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
    }
    return recoveryClientRef.current;
  }

  useEffect(() => {
    if (handledRef.current) return;
    handledRef.current = true;

    const search = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const errCode = search.get("error_code") || hash.get("error_code");
    const errDesc = search.get("error_description") || hash.get("error_description");
    const code = search.get("code");
    const tokenHash = search.get("token_hash") || hash.get("token_hash");
    const type = search.get("type") || hash.get("type");
    const accessToken = hash.get("access_token");
    const refreshToken = hash.get("refresh_token");
    // The route layout captures legacy fragment tokens before hydration.
    const legacyToken = window.__ebLinkToken ?? hash.get("token");
    if (window.__ebLinkToken) delete window.__ebLinkToken;

    const clearLinkFromAddressBar = () => {
      if (window.location.search || window.location.hash) {
        window.history.replaceState(null, "", window.location.pathname);
      }
    };

    if (errCode || errDesc) {
      clearLinkFromAddressBar();
      queueMicrotask(() =>
        setState({
          kind: "invalid",
          message: errCode === "otp_expired" ? "This reset link has expired. Please request a new one." : INVALID,
        })
      );
      return;
    }

    // Do not exchange one-time recovery material during page load. Email security
    // scanners commonly fetch and execute the landing page; require a deliberate
    // user click before consuming either a token_hash OTP or a PKCE authorization code.
    if (process.env.NEXT_PUBLIC_USE_SUPABASE_AUTH === "true") {
      if (code) {
        pendingVerificationRef.current = { kind: "pkce", code };
        queueMicrotask(() => setState({ kind: "confirm" }));
        return;
      }
      if (tokenHash && (type === "recovery" || type === "invite")) {
        pendingVerificationRef.current = {
          kind: "otp",
          tokenHash,
          type,
        };
        queueMicrotask(() => setState({ kind: "confirm" }));
        return;
      }
    }

    clearLinkFromAddressBar();

    (async () => {
      try {
        // The disposable browser suite exercises the retained FastAPI legacy mode.
        if (process.env.NEXT_PUBLIC_USE_SUPABASE_AUTH !== "true") {
          if (!legacyToken) {
            setState({ kind: "invalid", message: INVALID });
            return;
          }
          legacyTokenRef.current = legacyToken;
          await api("/auth/password/status", { method: "POST", body: { token: legacyToken } });
          setState({ kind: "ready" });
          return;
        }

        const supabase = createSupabaseBrowserClient();
        if (accessToken && refreshToken) {
          const { error: sessionError } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (sessionError) throw sessionError;
          setState({ kind: "ready" });
          return;
        }
        const { data } = await supabase.auth.getSession();
        setState(data.session ? { kind: "ready" } : { kind: "invalid", message: INVALID });
      } catch {
        setState({ kind: "invalid", message: INVALID });
      }
    })();
  }, []);

  async function onConfirmLink() {
    if (state.kind !== "confirm" || busy) return;
    const pending = pendingVerificationRef.current;
    if (!pending) {
      setState({ kind: "invalid", message: INVALID });
      return;
    }

    setBusy(true);
    try {
      // Remove the one-time credential from browser history only after the user
      // explicitly chooses to continue. Keeping it until then also makes refresh safe.
      if (window.location.search || window.location.hash) {
        window.history.replaceState(null, "", window.location.pathname);
      }

      const supabase = pending.kind === "otp" ? getRecoveryClient() : createSupabaseBrowserClient();
      if (pending.kind === "pkce") {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(pending.code);
        if (exchangeError) throw exchangeError;
      } else {
        const { error: verifyError } = await supabase.auth.verifyOtp({
          token_hash: pending.tokenHash,
          type: pending.type,
        });
        if (verifyError) throw verifyError;
      }
      pendingVerificationRef.current = null;
      setState({ kind: "ready" });
    } catch {
      pendingVerificationRef.current = null;
      setState({ kind: "invalid", message: INVALID });
    } finally {
      setBusy(false);
    }
  }

  const policyOk = POLICY.every((r) => r.test(password));
  const canSubmit = state.kind === "ready" && policyOk && password === confirm && !busy;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      if (process.env.NEXT_PUBLIC_USE_SUPABASE_AUTH !== "true") {
        const token = legacyTokenRef.current;
        if (!token) throw new Error("Password link is no longer available.");
        await api("/auth/password/reset", {
          method: "POST",
          body: { token, new_password: password },
        });
        legacyTokenRef.current = null;
        setState({ kind: "done" });
        return;
      }

      const supabase = recoveryClientRef.current ?? createSupabaseBrowserClient();
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(updateError.message || "Unable to update password.");
        return;
      }
      await supabase.auth.signOut();
      recoveryClientRef.current = null;
      setState({ kind: "done" });
    } catch {
      setError("Unable to update password. Please request a new link.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      eyebrow="Account setup and recovery"
      title="Set a new password"
      intro="Choose a strong password (at least 12 characters with upper/lower-case letters, a number, and a symbol)."
    >
      {state.kind === "checking" && (
        <div className="flex items-center gap-2 text-sm text-[var(--fg-muted)] py-4">
          <Loader2 className="w-4 h-4 animate-spin" /> Checking secure account link…
        </div>
      )}

      {state.kind === "confirm" && (
        <div className="space-y-4">
          <p className="text-sm text-[var(--fg-muted)]">
            Your secure password link is ready. Continue to verify it and open the password form.
          </p>
          <button type="button" onClick={onConfirmLink} disabled={busy} className={authButtonCls}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
            Continue to password reset
          </button>
        </div>
      )}

      {state.kind === "invalid" && (
        <div className="space-y-4">
          <AuthAlert tone="error">{state.message}</AuthAlert>
          <Link href="/forgot-password" className={authButtonCls}>
            Request a new reset link <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      )}

      {state.kind === "ready" && (
        <form onSubmit={onSubmit} className="space-y-4">
          {error && <AuthAlert tone="error">{error}</AuthAlert>}
          <div>
            <label htmlFor={passwordId} className={authLabelCls}>
              New password
            </label>
            <div className="relative">
              <input
                id={passwordId}
                type={show ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={authInputCls}
                autoComplete="new-password"
                required
              />
              <button
                type="button"
                onClick={() => setShow((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--fg-muted)]"
                aria-label={show ? "Hide password" : "Show password"}
              >
                {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <ul className="mt-2 space-y-1 text-xs">
              {POLICY.map((r) => (
                <li key={r.label} className={r.test(password) ? "text-emerald-600" : "text-[var(--fg-muted)]"}>
                  {r.test(password) ? "✓" : "•"} {r.label}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <label htmlFor={confirmId} className={authLabelCls}>
              Confirm password
            </label>
            <input
              id={confirmId}
              type={show ? "text" : "password"}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className={authInputCls}
              autoComplete="new-password"
              required
            />
          </div>

          <button type="submit" disabled={!canSubmit} className={authButtonCls}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
            Save password
          </button>
        </form>
      )}

      {state.kind === "done" && (
        <div className="space-y-4">
          <AuthAlert tone="ok">
            {process.env.NEXT_PUBLIC_USE_SUPABASE_AUTH === "true"
              ? "Your password has been updated. You can now sign in."
              : "Your password has been saved. Any other signed-in sessions were signed out."}
          </AuthAlert>
          <Link href="/login" className={authButtonCls}>
            Continue to sign in <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      )}
    </AuthCard>
  );
}
