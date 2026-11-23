"use client";

import { useState, useEffect, type FormEvent } from "react";
import { Mail, CheckCircle2, AlertCircle, Send, Loader2, X, ShieldCheck } from "lucide-react";
import { usePortalAuth } from "@/context/PortalAuthContext";
import {
  submitInvestorComment,
  fetchInvestorAlertPreferences,
  saveInvestorAlertPreferences,
} from "@/lib/cms-api";

export function InvestorAlertsView() {
  const { user } = usePortalAuth();

  // Combined Form State
  const [email, setEmail] = useState(user?.email || "");
  const [publications, setPublications] = useState({
    disclosure: true,
    financial_statement: true,
    annual_report: false,
    announcements: false,
  });
  const [comment, setComment] = useState("");
  const [consent, setConsent] = useState(false);

  // Status & Feedback States
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);

  // Load saved preferences or pre-fill with authenticated investor email
  useEffect(() => {
    let active = true;

    fetchInvestorAlertPreferences()
      .then((data) => {
        if (!active) return;
        if (data?.email) {
          setEmail(data.email);
        } else if (user?.email) {
          setEmail(user.email);
        }
        if (data) {
          setPublications({
            disclosure: Boolean(data.disclosure),
            financial_statement: Boolean(data.financial_statement),
            annual_report: Boolean(data.annual_report),
            announcements: Boolean(data.announcements),
          });
        }
      })
      .catch(() => {
        if (active && user?.email) {
          setEmail(user.email);
        }
      });

    return () => {
      active = false;
    };
  }, [user?.email]);

  const togglePub = (key: keyof typeof publications) => {
    setPublications((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setSuccess(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setError("Please provide a valid email address.");
      return;
    }

    if (!consent) {
      setError("Consent to the Privacy Notice is required.");
      return;
    }

    const trimmedComment = comment.trim();
    if (trimmedComment && trimmedComment.length < 5) {
      setError("Comment must be at least 5 characters.");
      return;
    }

    if (trimmedComment.length > 2000) {
      setError("Comment cannot exceed 2,000 characters.");
      return;
    }

    setBusy(true);
    try {
      // 1. Submit investor comment if provided (or both if comment filled)
      let commentRecorded = false;
      if (trimmedComment) {
        await submitInvestorComment({
          comment: trimmedComment,
        });
        commentRecorded = true;
      }

      // 2. Save / update publication alert preferences
      const activePubs = Object.entries(publications)
        .filter(([, v]) => v)
        .map(([k]) => k);

      await saveInvestorAlertPreferences({
        email: trimmedEmail,
        publications: activePubs,
        consent,
      });

      if (commentRecorded) {
        setSuccess("Your alert preferences and comment have been submitted successfully.");
        setComment("");
      } else {
        setSuccess("Your alert preferences have been updated successfully.");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to process submission. Please try again.";
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Header */}
      <div className="border-b border-line pb-6">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-brand" />
          <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl uppercase">
            Investor Alerts
          </h1>
        </div>
        <p className="mt-1 text-xs text-ink-subtle">
          Subscribe to immediate regulatory notices, quarterly financial statement releases, and corporate publications.
        </p>
      </div>

      {/* Single Combined Form Card */}
      <div className="rounded-lg border border-line-strong bg-paper p-6 sm:p-8 shadow-sm">
        {error && (
          <div
            id="comment-error-alert"
            role="alert"
            className="mb-6 flex items-start gap-2.5 rounded border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-500"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div
            id="comment-success-alert"
            role="status"
            className="mb-6 flex items-start gap-2.5 rounded border border-emerald-500/40 bg-emerald-500/10 p-4 text-xs text-emerald-500"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-1">
              <p className="font-semibold">Submission Received</p>
              <p className="text-emerald-600 dark:text-emerald-400">{success}</p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* 1. Email */}
          <div>
            <label htmlFor="alert-email" className="block text-xs font-semibold text-ink">
              Email: <span className="text-rose-500">*</span>
            </label>
            <div className="relative mt-2">
              <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-subtle" />
              <input
                id="alert-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter your email address"
                className="w-full rounded border border-line-strong bg-panel py-2.5 pl-10 pr-4 text-xs text-ink placeholder:text-ink-subtle focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
              />
            </div>
          </div>

          {/* 2. Alert Preferences */}
          <div>
            <h3 className="block text-xs font-semibold text-ink">
              An alert when the following publications are available <span className="text-rose-500">*</span>
            </h3>
            <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
              <label className="flex items-center gap-2.5 rounded border border-line bg-panel p-3 text-xs text-ink cursor-pointer hover:border-brand/50">
                <input
                  type="checkbox"
                  checked={publications.disclosure}
                  onChange={() => togglePub("disclosure")}
                  className="rounded border-line-strong text-brand focus:ring-brand"
                />
                <span className="font-medium">Disclosure</span>
              </label>

              <label className="flex items-center gap-2.5 rounded border border-line bg-panel p-3 text-xs text-ink cursor-pointer hover:border-brand/50">
                <input
                  type="checkbox"
                  checked={publications.financial_statement}
                  onChange={() => togglePub("financial_statement")}
                  className="rounded border-line-strong text-brand focus:ring-brand"
                />
                <span className="font-medium">Financial Statement</span>
              </label>

              <label className="flex items-center gap-2.5 rounded border border-line bg-panel p-3 text-xs text-ink cursor-pointer hover:border-brand/50">
                <input
                  type="checkbox"
                  checked={publications.annual_report}
                  onChange={() => togglePub("annual_report")}
                  className="rounded border-line-strong text-brand focus:ring-brand"
                />
                <span className="font-medium">Annual Report (Form 56-1)</span>
              </label>

              <label className="flex items-center gap-2.5 rounded border border-line bg-panel p-3 text-xs text-ink cursor-pointer hover:border-brand/50">
                <input
                  type="checkbox"
                  checked={publications.announcements}
                  onChange={() => togglePub("announcements")}
                  className="rounded border-line-strong text-brand focus:ring-brand"
                />
                <span className="font-medium">General Announcements &amp; News</span>
              </label>
            </div>
          </div>

          {/* 3. Comment */}
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="comment-body" className="block text-xs font-semibold text-ink">
                Comment
              </label>
              <span
                className={`text-[0.68rem] font-mono ${
                  comment.length > 2000 ? "text-rose-500 font-bold" : "text-ink-subtle"
                }`}
              >
                {comment.length} / 2000
              </span>
            </div>
            <textarea
              id="comment-body"
              rows={6}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Write your question, suggestion, or comment here..."
              maxLength={2000}
              className="mt-2 w-full rounded border border-line-strong bg-panel p-3 text-xs text-ink placeholder:text-ink-subtle focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand leading-relaxed resize-y"
            />
          </div>

          {/* 4. Privacy Policy Consent */}
          <div className="border-t border-line pt-5">
            <label className="flex items-start gap-3 cursor-pointer text-xs text-ink-muted leading-relaxed">
              <input
                type="checkbox"
                required
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5 rounded border-line-strong text-brand focus:ring-brand shrink-0"
              />
              <span>
                I have read and accepted the terms and conditions specified in the{" "}
                <button
                  type="button"
                  onClick={() => setShowPrivacyModal(true)}
                  className="text-brand underline underline-offset-2 hover:opacity-80 font-medium inline"
                >
                  Privacy Notice
                </button>{" "}
                and consent to the processing of my personal data.
              </span>
            </label>
          </div>

          {/* 5. Submit Button */}
          <div>
            <button
              type="submit"
              disabled={busy || comment.length > 2000}
              className="inline-flex items-center justify-center gap-2 rounded bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-700 px-8 py-2.5 text-xs font-semibold uppercase tracking-wider text-white shadow transition disabled:opacity-50 cursor-pointer"
            >
              {busy ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Submitting...</span>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  <span>Submit</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Privacy Notice Modal */}
      {showPrivacyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#000000]/70 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-lg border border-line bg-paper p-6 shadow-2xl space-y-4 text-xs text-ink">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h3 className="text-sm font-bold uppercase tracking-wider text-ink flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-brand" />
                <span>Privacy Notice</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowPrivacyModal(false)}
                className="text-ink-subtle hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 text-ink-muted leading-relaxed max-h-60 overflow-y-auto pr-1">
              <p>
                EDEN BOUNTY Sdn. Bhd. is committed to protecting your personal data in accordance with the Personal Data Protection Act 2010 (PDPA) of Malaysia and international data privacy standards.
              </p>
              <p>
                By subscribing to Investor Alerts or submitting inquiries, you consent to the collection, storage, and processing of your email address and message contents solely for the purpose of investor relations communications, compliance notices, and authorized corporate disclosures.
              </p>
              <p>
                Your personal details will never be sold, disclosed, or transferred to unassociated third parties without statutory or regulatory mandate.
              </p>
            </div>
            <div className="flex justify-end pt-2 border-t border-line">
              <button
                type="button"
                onClick={() => setShowPrivacyModal(false)}
                className="px-4 py-2 rounded bg-brand text-brand-contrast text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
