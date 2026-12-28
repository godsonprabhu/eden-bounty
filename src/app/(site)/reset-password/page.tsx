"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff, Loader2, Lock } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { api } from "@/lib/api";
import { AuthAlert, AuthCard, authButtonCls, authInputCls, authLabelCls } from "@/components/site/AuthCard";

declare global {
  interface Window {
    __ebLinkToken?: string;
  }
}

type State =
  | { kind: "checking" }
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
    // The route layout captures fragment tokens before hydration and removes them from
    // browser history/referrer exposure. Consume the in-memory value exactly once.
    const legacyToken = window.__ebLinkToken ?? hash.get("token");
    if (window.__ebLinkToken) delete window.__ebLinkToken;

    if (window.location.search || window.location.hash) {
      window.history.replaceState(null, "", window.location.pathname);
    }

    (async () => {
      if (errCode || errDesc) {
        setState({
          kind: "invalid",
          message: errCode === "otp_expired" ? "This reset link has expired. Please request a new one." : INVALID,
        });
        return;
      }
      try {
        // The disposable browser suite exercises the retained FastAPI legacy mode.
        // Production Supabase mode continues to use Supabase OTP/PKCE verification below.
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
        if (code) {
          const { error: exErr } = await supabase.auth.exchangeCodeForSession(code);
          if (exErr) throw exErr;
          setState({ kind: "ready" });
          return;
        }
        if (tokenHash && (type === "recovery" || type === "invite")) {
          const { error: vErr } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
          if (vErr) throw vErr;
          setState({ kind: "ready" });
          return;
        }
        if (accessToken && refreshToken) {
          const { error: sErr } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (sErr) throw sErr;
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

      const supabase = createSupabaseBrowserClient();
      const { error: uErr } = await supabase.auth.updateUser({ password });
      if (uErr) {
        setError(uErr.message || "Unable to update password.");
        return;
      }
      await supabase.auth.signOut();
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
          <Loader2 className="w-4 h-4 animate-spin" /> Verifying secure account link…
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
          <AuthAlert tone="ok">{process.env.NEXT_PUBLIC_USE_SUPABASE_AUTH === "true" ? "Your password has been updated. You can now sign in." : "Your password has been saved. Any other signed-in sessions were signed out."}</AuthAlert>
          <Link href="/login" className={authButtonCls}>
            Continue to sign in <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      )}
    </AuthCard>
  );
}
