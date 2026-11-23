"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Eye, EyeOff, Lock, X, ArrowRight, ShieldCheck, CheckCircle2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { BrandMark } from "@/components/site/primitives";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { INVESTOR_SECTIONS, type InvestorSectionId } from "@/data/investorData";

interface InvestorLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetSection?: InvestorSectionId | string;
}

export function InvestorLoginModal({ isOpen, onClose, targetSection = "highlights" }: InvestorLoginModalProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  // Lock body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const sectionMeta = INVESTOR_SECTIONS.find((s) => s.id === targetSection);

  const fillTestCredentials = () => {
    setEmail("investor@edenbounty.org");
    setPassword("Investor2026!");
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);

    if (!email.trim() || !password) {
      setError("Please enter your registered investor email and password.");
      return;
    }

    setBusy(true);
    try {
      await api("/investor/login", {
        method: "POST",
        body: { email: email.trim(), password },
      });
      setSuccess(true);
      setTimeout(() => {
        onClose();
        router.push(`/investors/portal?section=${targetSection}`);
      }, 500);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError("Invalid email or password. Use test credentials or verify account.");
      } else if (err instanceof ApiError && err.status === 403) {
        setError(err.detail || "Account access restricted. Please contact investor relations.");
      } else {
        setError(err instanceof ApiError ? err.detail : "Unable to authenticate. Please try again.");
      }
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/75 backdrop-blur-md transition-opacity animate-in fade-in duration-200"
      />

      {/* Modal Dialog Card */}
      <div className="relative z-10 w-full max-w-[520px] overflow-hidden border border-line-strong bg-paper p-6 shadow-2xl sm:p-8 animate-in zoom-in-95 duration-200">
        {/* Subtle accent border top */}
        <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-brand via-emerald-400 to-brand" />

        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="absolute right-4 top-4 rounded-md p-1.5 text-ink-muted hover:bg-panel-2 hover:text-ink transition-colors"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3">
          <BrandMark className="h-9 w-9" />
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.22em] text-ink">EDEN BOUNTY</span>
              <span className="rounded bg-brand/10 px-1.5 py-0.5 font-mono text-[0.62rem] font-semibold text-brand">PORTAL</span>
            </div>
            <p className="font-mono text-[0.65rem] uppercase tracking-[0.16em] text-ink-subtle">
              Investor Relations Secure Access
            </p>
          </div>
        </div>

        {/* Section Context Notice */}
        {sectionMeta && (
          <div className="mt-5 flex items-center gap-2.5 rounded border border-brand/30 bg-brand/5 px-3 py-2 text-xs text-ink-muted">
            <Lock className="h-3.5 w-3.5 text-brand shrink-0" />
            <span>
              Authentication required for <strong className="text-ink font-semibold">{sectionMeta.label}</strong>
            </span>
          </div>
        )}

        {/* Error message */}
        {error && (
          <div role="alert" className="mt-4 flex items-start gap-2.5 rounded border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-500">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Success message */}
        {success && (
          <div role="status" className="mt-4 flex items-center gap-2.5 rounded border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-500">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Authentication successful. Opening dashboard...</span>
          </div>
        )}

        {/* Login Form */}
        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="investor-modal-email" className="block font-mono text-[0.68rem] uppercase tracking-[0.18em] text-ink-muted">
              Registered Investor Email
            </label>
            <input
              id="investor-modal-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="e.g. investor@edenbounty.org"
              className="mt-1.5 block w-full rounded border border-line-strong bg-panel px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-subtle focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="investor-modal-password" className="block font-mono text-[0.68rem] uppercase tracking-[0.18em] text-ink-muted">
                Password
              </label>
              <button
                type="button"
                onClick={fillTestCredentials}
                className="font-mono text-[0.62rem] text-brand hover:underline"
              >
                Auto-fill test credentials
              </button>
            </div>
            <div className="relative mt-1.5">
              <input
                id="investor-modal-password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="block w-full rounded border border-line-strong bg-panel px-3.5 py-2.5 pr-10 text-sm text-ink placeholder:text-ink-subtle focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-subtle hover:text-ink"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || success}
            className="flex w-full items-center justify-center gap-2 rounded bg-brand px-4 py-3 text-xs font-semibold uppercase tracking-[0.18em] text-brand-ink transition-opacity hover:opacity-95 disabled:opacity-50 cursor-pointer"
          >
            {busy ? (
              <span>Authenticating...</span>
            ) : (
              <>
                <span>Sign in to Investor Dashboard</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>

        <div className="relative my-5 flex items-center justify-center">
          <div className="w-full border-t border-line" />
          <span className="absolute bg-paper px-3 font-mono text-[0.62rem] uppercase tracking-[0.18em] text-ink-subtle">
            Or continue with
          </span>
        </div>

        <GoogleSignInButton role="INVESTOR" label="Continue with Google (Investor)" />

        {/* Footer info */}
        <div className="mt-6 border-t border-line pt-4 text-center">
          <p className="text-xs text-ink-muted">
            Need an investor account?{" "}
            <a
              href="mailto:contact@edenbounty.org?subject=Investor%20Credentials%20Request"
              className="font-semibold text-brand underline underline-offset-4 hover:opacity-80"
            >
              Request investor credentials
            </a>
          </p>
          <div className="mt-3 flex items-center justify-center gap-1.5 font-mono text-[0.62rem] text-ink-subtle">
            <ShieldCheck className="h-3.5 w-3.5 text-brand" />
            <span>256-bit Encrypted Session · EDEN BOUNTY Sdn. Bhd.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
