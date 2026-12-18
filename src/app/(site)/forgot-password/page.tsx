"use client";

import { Suspense, useId, useState, useEffect, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  RotateCcw,
} from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { AuthAlert, AuthCard, authButtonCls, authInputCls, authLabelCls } from "@/components/site/AuthCard";
import { cn } from "@/lib/utils";

const EMAIL_REGEX = /^[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+$/;

type RecoveryStep = "REQUEST_EMAIL" | "VERIFY_OTP" | "RESET_PASSWORD" | "SUCCESS";

function ForgotPasswordForm() {
  const params = useSearchParams();
  const defaultLoginPath = params.get("from") === "investor" ? "/investors/login" : "/login";

  const [step, setStep] = useState<RecoveryStep>("REQUEST_EMAIL");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [resolvedLoginPath, setResolvedLoginPath] = useState(defaultLoginPath);

  // Timers
  const [expiresInSeconds, setExpiresInSeconds] = useState(300); // 5 minutes
  const [resendCooldown, setResendCooldown] = useState(60); // 60s cooldown

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const emailId = useId();
  const otpId = useId();
  const newPasswordId = useId();
  const confirmPasswordId = useId();

  // Password requirements calculation matching corporate Argon2id standard
  const passChecks = {
    length: newPassword.length >= 12,
    upper: /[A-Z]/.test(newPassword),
    lower: /[a-z]/.test(newPassword),
    digit: /[0-9]/.test(newPassword),
    special: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>/?`~]/.test(newPassword),
  };
  const isPasswordStrong = Object.values(passChecks).every(Boolean);
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;

  // Countdown timer for 5-minute OTP expiration
  useEffect(() => {
    if (step !== "VERIFY_OTP" || expiresInSeconds <= 0) return;
    const timer = setInterval(() => {
      setExpiresInSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [step, expiresInSeconds]);

  // Cooldown timer for 60-second OTP resend
  useEffect(() => {
    if (step !== "VERIFY_OTP" || resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [step, resendCooldown]);

  const formatTimer = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  // STEP 1: Request OTP
  const handleRequestOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setInfoMessage(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(cleanEmail)) {
      setError("Please enter a valid email address.");
      return;
    }

    setBusy(true);
    try {
      if (process.env.NEXT_PUBLIC_USE_SUPABASE_AUTH === "true") {
        const supabase = createSupabaseBrowserClient();
        const { error: recErr } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (recErr) {
          setError(recErr.message || "Unable to process password recovery request.");
          return;
        }
        setInfoMessage("If an account exists for this email, a password reset link has been sent.");
        return;
      }

      const res = await api<{ message: string }>("/auth/password/otp/request", {
        method: "POST",
        body: { email: cleanEmail },
      });
      setInfoMessage(res.message);
      setExpiresInSeconds(300); // 5 min
      setResendCooldown(60); // 60s
      setOtp("");
      setStep("VERIFY_OTP");
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setError(err.detail || "Unable to process password recovery request.");
      } else {
        setError("Unable to connect to service. Please check your network connection.");
      }
    } finally {
      setBusy(false);
    }
  };

  // Resend OTP handler
  const handleResendOtp = async () => {
    if (busy || resendCooldown > 0) return;
    setError(null);
    setBusy(true);
    try {
      if (process.env.NEXT_PUBLIC_USE_SUPABASE_AUTH === "true") {
        const supabase = createSupabaseBrowserClient();
        const { error: recErr } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (recErr) {
          setError(recErr.message || "Unable to process password recovery request.");
          return;
        }
        setInfoMessage("If an account exists for this email, a password reset link has been sent.");
        return;
      }

      const res = await api<{ message: string }>("/auth/password/otp/request", {
        method: "POST",
        body: { email: email.trim().toLowerCase() },
      });
      setInfoMessage(res.message);
      setExpiresInSeconds(300);
      setResendCooldown(60);
      setOtp("");
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setError(err.detail || "Unable to resend verification code.");
      } else {
        setError("Unable to resend code at this time.");
      }
    } finally {
      setBusy(false);
    }
  };

  // STEP 2: Verify OTP
  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);

    const cleanOtp = otp.trim().replace(/\s+/g, "");
    if (!/^\d{6}$/.test(cleanOtp)) {
      setError("Please enter a valid 6-digit numerical verification code.");
      return;
    }

    if (expiresInSeconds <= 0) {
      setError("Verification code has expired. Please request a new code.");
      return;
    }

    setBusy(true);
    try {
      const res = await api<{
        success: boolean;
        reset_token: string;
        message: string;
      }>("/auth/password/otp/verify", {
        method: "POST",
        body: { email: email.trim().toLowerCase(), otp: cleanOtp },
      });

      if (!res?.reset_token) {
        setError("Verification succeeded but no reset session was returned. Please request a new code.");
        return;
      }
      setResetToken(res.reset_token);
      setStep("RESET_PASSWORD");
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setError(err.detail || "Invalid or expired verification code.");
      } else {
        setError("Failed to verify code. Please try again.");
      }
    } finally {
      setBusy(false);
    }
  };

  // STEP 3: Reset Password
  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);

    if (!resetToken) {
      setError("Reset session expired. Please start recovery again.");
      setStep("REQUEST_EMAIL");
      return;
    }

    if (!isPasswordStrong) {
      setError("Password does not meet all corporate security requirements.");
      return;
    }

    if (!passwordsMatch) {
      setError("Passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      const res = await api<{
        account_type: string;
        login_path: string;
      }>("/auth/password/otp/reset", {
        method: "POST",
        body: { reset_token: resetToken, new_password: newPassword },
      });

      if (res?.login_path) {
        setResolvedLoginPath(res.login_path);
      }
      setStep("SUCCESS");
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setError(err.detail || "Unable to reset password.");
      } else {
        setError("Failed to update password. Please try again.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard
      eyebrow="Account Recovery"
      title={
        step === "REQUEST_EMAIL"
          ? "Forgot password?"
          : step === "VERIFY_OTP"
          ? "Verify identity"
          : step === "RESET_PASSWORD"
          ? "Set new password"
          : "Password updated"
      }
      intro={
        step === "REQUEST_EMAIL"
          ? "Enter your registered corporate or investor email address to receive a secure single-use 6-digit verification code."
          : step === "VERIFY_OTP"
          ? `Enter the 6-digit verification code sent to ${email}. The code is valid for 5 minutes.`
          : step === "RESET_PASSWORD"
          ? "Choose a strong password meeting EDEN BOUNTY corporate security standards."
          : "Your password has been changed successfully. All previous active sessions have been safely invalidated."
      }
    >
      {error && <AuthAlert tone="error">{error}</AuthAlert>}
      {infoMessage && step === "VERIFY_OTP" && !error && (
        <AuthAlert tone="ok">{infoMessage}</AuthAlert>
      )}

      {/* STEP 1: REQUEST EMAIL */}
      {step === "REQUEST_EMAIL" && (
        <form onSubmit={handleRequestOtp} noValidate aria-label="Request password reset code" className="mt-8 space-y-5">
          <div>
            <label htmlFor={emailId} className={authLabelCls}>
              Registered Email Address *
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" aria-hidden="true" />
              <input
                id={emailId}
                name="email"
                type="email"
                autoComplete="email"
                required
                disabled={busy}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className={authInputCls}
              />
            </div>
          </div>

          <div className="rounded-[2px] border border-line bg-panel-2 p-3 text-xs text-ink-muted">
            <span className="font-semibold text-ink block mb-1">Administrative Access:</span>
            <span>
              Administrators reset credentials through internal infrastructure procedures as documented in the deployment guide.
            </span>
          </div>

          <button type="submit" disabled={busy} aria-busy={busy} className={authButtonCls}>
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Sending Verification Code…
              </>
            ) : (
              <>
                Send 6-Digit Code <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
              </>
            )}
          </button>
        </form>
      )}

      {/* STEP 2: VERIFY OTP */}
      {step === "VERIFY_OTP" && (
        <form onSubmit={handleVerifyOtp} noValidate aria-label="Enter verification code" className="mt-8 space-y-5">
          <div>
            <div className="flex items-baseline justify-between mb-2">
              <label htmlFor={otpId} className={authLabelCls}>
                6-Digit Security Code *
              </label>
              <div className="flex items-center gap-1.5 text-xs font-mono">
                <Clock className="h-3.5 w-3.5 text-brand" />
                <span className={expiresInSeconds < 60 ? "text-rose-500 font-semibold" : "text-ink-muted"}>
                  {formatTimer(expiresInSeconds)}
                </span>
              </div>
            </div>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" aria-hidden="true" />
              <input
                id={otpId}
                name="otp"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                autoComplete="one-time-code"
                required
                disabled={busy || expiresInSeconds <= 0}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                className={cn(authInputCls, "font-mono text-center tracking-[0.5em] text-lg font-bold pr-11")}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-ink-subtle">
              Maximum 5 attempts allowed before code invalidation.
            </p>
          </div>

          <div className="flex items-center justify-between text-xs text-ink-muted pt-1">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStep("REQUEST_EMAIL");
              }}
              className="text-ink-subtle hover:text-ink underline underline-offset-4 cursor-pointer"
            >
              Change email address
            </button>

            <button
              type="button"
              onClick={handleResendOtp}
              disabled={busy || resendCooldown > 0}
              className="text-brand font-semibold hover:text-brand-hover disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center gap-1"
            >
              <RotateCcw className="h-3 w-3" />
              <span>{resendCooldown > 0 ? `Resend code (${resendCooldown}s)` : "Resend code"}</span>
            </button>
          </div>

          <button
            type="submit"
            disabled={busy || otp.length !== 6 || expiresInSeconds <= 0}
            aria-busy={busy}
            className={authButtonCls}
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Verifying Code…
              </>
            ) : (
              <>
                Verify & Proceed <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
              </>
            )}
          </button>
        </form>
      )}

      {/* STEP 3: RESET PASSWORD */}
      {step === "RESET_PASSWORD" && (
        <form onSubmit={handleResetPassword} noValidate aria-label="Enter new password" className="mt-8 space-y-5">
          <div>
            <label htmlFor={newPasswordId} className={authLabelCls}>
              New Password *
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" aria-hidden="true" />
              <input
                id={newPasswordId}
                name="newPassword"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                disabled={busy}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Create new password"
                className={cn(authInputCls, "pr-12")}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute inset-y-0 right-0 flex w-12 cursor-pointer items-center justify-center text-ink-subtle hover:text-ink"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor={confirmPasswordId} className={authLabelCls}>
              Confirm New Password *
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" aria-hidden="true" />
              <input
                id={confirmPasswordId}
                name="confirmPassword"
                type={showConfirmPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                disabled={busy}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat new password"
                className={cn(authInputCls, "pr-12")}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((v) => !v)}
                className="absolute inset-y-0 right-0 flex w-12 cursor-pointer items-center justify-center text-ink-subtle hover:text-ink"
                aria-label={showConfirmPassword ? "Hide password" : "Show password"}
              >
                {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Password Security Rules */}
          <div className="rounded-[2px] border border-line bg-panel p-3 text-[11px] space-y-1.5">
            <span className="font-mono text-[10px] uppercase text-ink-subtle block font-semibold">
              Security Standards (Argon2id Salted Hash):
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-ink-muted">
              <span className={`flex items-center gap-1 ${passChecks.length ? "text-emerald-600 font-semibold" : ""}`}>
                {passChecks.length ? <Check className="h-3 w-3" /> : "•"} 12+ Characters
              </span>
              <span className={`flex items-center gap-1 ${passChecks.upper ? "text-emerald-600 font-semibold" : ""}`}>
                {passChecks.upper ? <Check className="h-3 w-3" /> : "•"} Uppercase (A-Z)
              </span>
              <span className={`flex items-center gap-1 ${passChecks.lower ? "text-emerald-600 font-semibold" : ""}`}>
                {passChecks.lower ? <Check className="h-3 w-3" /> : "•"} Lowercase (a-z)
              </span>
              <span className={`flex items-center gap-1 ${passChecks.digit ? "text-emerald-600 font-semibold" : ""}`}>
                {passChecks.digit ? <Check className="h-3 w-3" /> : "•"} Digit (0-9)
              </span>
              <span className={`flex items-center gap-1 ${passChecks.special ? "text-emerald-600 font-semibold" : ""}`}>
                {passChecks.special ? <Check className="h-3 w-3" /> : "•"} Symbol (!@#$…)
              </span>
              <span className={`flex items-center gap-1 ${passwordsMatch ? "text-emerald-600 font-semibold" : ""}`}>
                {passwordsMatch ? <Check className="h-3 w-3" /> : "•"} Passwords Match
              </span>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || !isPasswordStrong || !passwordsMatch}
            aria-busy={busy}
            className={authButtonCls}
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Updating Password…
              </>
            ) : (
              <>
                Update Password & Invalidate Sessions{" "}
                <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
              </>
            )}
          </button>
        </form>
      )}

      {/* STEP 4: SUCCESS */}
      {step === "SUCCESS" && (
        <div className="mt-8 space-y-6 text-center">
          <div className="flex justify-center">
            <div className="h-14 w-14 rounded-full bg-emerald-500/10 flex items-center justify-center border border-emerald-500/30 text-emerald-500">
              <CheckCircle2 className="h-8 w-8" />
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm text-ink-muted">
              Your password has been securely reset using Argon2id. You can now sign in using your new credentials.
            </p>
          </div>

          <Link
            href={resolvedLoginPath}
            className="flex min-h-[3.25rem] w-full items-center justify-center gap-3 bg-brand px-5 text-[0.8rem] font-semibold uppercase tracking-[0.18em] text-brand-ink transition-colors hover:bg-brand-hover"
          >
            <span>Proceed to Sign In</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      )}

      <div className="mt-8 border-t border-line pt-6 text-xs text-ink-subtle">
        <Link
          href={defaultLoginPath}
          className="inline-flex min-h-11 items-center gap-2 font-mono uppercase tracking-[0.18em] hover:text-brand"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to sign in
        </Link>
      </div>
    </AuthCard>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense>
      <ForgotPasswordForm />
    </Suspense>
  );
}
