"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ArrowRight,
} from "lucide-react";
import { useAdminAuth } from "@/context/AdminAuthContext";
import { apiChangeAdminPassword } from "@/lib/admin-api";
import { cn } from "@/lib/utils";

export default function AdminChangePasswordPage() {
  const router = useRouter();
  const { user, csrfToken, refreshSession } = useAdminAuth();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Password policy checks
  const hasMinLength = newPassword.length >= 12;
  const hasUpper = /[A-Z]/.test(newPassword);
  const hasLower = /[a-z]/.test(newPassword);
  const hasDigit = /[0-9]/.test(newPassword);
  const hasSymbol = /[^A-Za-z0-9]/.test(newPassword);
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;
  const isDifferentFromCurrent = newPassword.length > 0 && newPassword !== currentPassword;

  const isFormValid =
    currentPassword.length > 0 &&
    hasMinLength &&
    hasUpper &&
    hasLower &&
    hasDigit &&
    hasSymbol &&
    passwordsMatch &&
    isDifferentFromCurrent;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormValid || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await apiChangeAdminPassword(
        {
          current_password: currentPassword,
          new_password: newPassword,
          confirm_password: confirmPassword,
        },
        csrfToken
      );

      setSuccessMessage(res.message || "Password updated successfully. Other active sessions revoked.");
      await refreshSession();

      setTimeout(() => {
        router.push("/admin");
      }, 1500);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to update password. Please check your credentials.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6 py-4">
      {/* Page Header */}
      <div>
        <h1 className="text-xl font-heading font-bold text-ink flex items-center gap-2.5">
          <KeyRound className="h-5 w-5 text-brand" />
          <span>Change Administrator Password</span>
        </h1>
        <p className="text-xs text-ink-muted mt-1">
          Manage your administrative authentication credentials and session security.
        </p>
      </div>

      {/* Mandatory First-Login Alert Banner */}
      {user?.must_change_password && (
        <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-[2px] flex items-start gap-3">
          <ShieldAlert className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="text-xs font-heading font-bold text-amber-300">
              First-Login Password Setup Required
            </h2>
            <p className="text-xs text-ink-muted leading-relaxed">
              A temporary password was assigned to your administrator account ({user.email}). For corporate security compliance, you must establish a personal password conforming to the company security policy before accessing central console operations.
            </p>
          </div>
        </div>
      )}

      {/* Error Message */}
      {errorMessage && (
        <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-[2px] flex items-center gap-2 text-xs text-red-400 font-mono">
          <XCircle className="h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Success Message */}
      {successMessage && (
        <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-[2px] flex items-center gap-2 text-xs text-emerald-400 font-mono">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMessage} Redirecting to dashboard...</span>
        </div>
      )}

      {/* Password Change Form */}
      <form onSubmit={handleSubmit} className="eb-glass rounded-[2px] border border-line p-6 space-y-5">
        {/* Account Info Pill */}
        <div className="flex items-center justify-between pb-4 border-b border-line text-xs font-mono">
          <span className="text-ink-subtle">Authenticated Administrator:</span>
          <span className="text-ink font-semibold">{user?.email}</span>
        </div>

        {/* Current Password */}
        <div className="space-y-1.5">
          <label className="block text-xs font-heading font-semibold text-ink">
            Current Password <span className="text-red-400">*</span>
          </label>
          <div className="relative">
            <input
              type={showCurrent ? "text" : "password"}
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Enter current password"
              className="w-full px-3 py-2 pr-10 text-xs bg-panel border border-line rounded-[2px] text-ink font-mono focus:outline-hidden focus:border-brand"
            />
            <button
              type="button"
              onClick={() => setShowCurrent(!showCurrent)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-subtle hover:text-ink cursor-pointer"
            >
              {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* New Password */}
        <div className="space-y-1.5">
          <label className="block text-xs font-heading font-semibold text-ink">
            New Password <span className="text-red-400">*</span>
          </label>
          <div className="relative">
            <input
              type={showNew ? "text" : "password"}
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Enter new strong password"
              className="w-full px-3 py-2 pr-10 text-xs bg-panel border border-line rounded-[2px] text-ink font-mono focus:outline-hidden focus:border-brand"
            />
            <button
              type="button"
              onClick={() => setShowNew(!showNew)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-subtle hover:text-ink cursor-pointer"
            >
              {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Confirm New Password */}
        <div className="space-y-1.5">
          <label className="block text-xs font-heading font-semibold text-ink">
            Confirm New Password <span className="text-red-400">*</span>
          </label>
          <div className="relative">
            <input
              type={showConfirm ? "text" : "password"}
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              className="w-full px-3 py-2 pr-10 text-xs bg-panel border border-line rounded-[2px] text-ink font-mono focus:outline-hidden focus:border-brand"
            />
            <button
              type="button"
              onClick={() => setShowConfirm(!showConfirm)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-subtle hover:text-ink cursor-pointer"
            >
              {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Password Policy Checklist */}
        <div className="p-3 bg-panel-2 border border-line rounded-[2px] space-y-2">
          <span className="text-[11px] font-mono uppercase text-ink-subtle block font-semibold">
            Password Policy Requirements:
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
            <div className={cn("flex items-center gap-1.5", hasMinLength ? "text-emerald-400" : "text-ink-subtle")}>
              {hasMinLength ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
              <span>At least 12 characters ({newPassword.length}/12)</span>
            </div>
            <div className={cn("flex items-center gap-1.5", hasUpper ? "text-emerald-400" : "text-ink-subtle")}>
              {hasUpper ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
              <span>At least one uppercase letter (A-Z)</span>
            </div>
            <div className={cn("flex items-center gap-1.5", hasLower ? "text-emerald-400" : "text-ink-subtle")}>
              {hasLower ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
              <span>At least one lowercase letter (a-z)</span>
            </div>
            <div className={cn("flex items-center gap-1.5", hasDigit ? "text-emerald-400" : "text-ink-subtle")}>
              {hasDigit ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
              <span>At least one number (0-9)</span>
            </div>
            <div className={cn("flex items-center gap-1.5", hasSymbol ? "text-emerald-400" : "text-ink-subtle")}>
              {hasSymbol ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
              <span>At least one symbol (@#$%^&amp;*+=!)</span>
            </div>
            <div className={cn("flex items-center gap-1.5", passwordsMatch ? "text-emerald-400" : "text-ink-subtle")}>
              {passwordsMatch ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
              <span>Passwords match</span>
            </div>
          </div>
        </div>

        {/* Submit Button */}
        <div className="pt-2 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[11px] font-mono text-ink-subtle">
            <ShieldCheck className="h-3.5 w-3.5 text-brand" />
            <span>Argon2id Encrypted · Active sessions revoked</span>
          </div>

          <button
            type="submit"
            disabled={!isFormValid || isSubmitting}
            className="flex items-center gap-2 px-5 py-2.5 rounded-[2px] bg-brand text-brand-contrast text-xs font-heading font-semibold hover:bg-brand-hover transition-colors shadow-xs disabled:opacity-50 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Encrypting &amp; Saving...</span>
              </>
            ) : (
              <>
                <Lock className="h-3.5 w-3.5" />
                <span>Save New Password</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
