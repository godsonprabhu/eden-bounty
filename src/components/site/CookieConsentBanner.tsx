"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ShieldCheck, SlidersHorizontal, X } from "lucide-react";

export const COOKIE_CONSENT_STORAGE_KEY = "eb_cookie_consent";
export const COOKIE_CONSENT_VERSION = 1;
export const OPEN_COOKIE_PREFERENCES_EVENT = "eb:open-cookie-preferences";

export interface CookieConsentRecord {
  version: number;
  necessary: true;
  optional: boolean;
  updatedAt: string;
}

const CONSENT_CHANGE_EVENT = "eb:cookie-consent-changed";
const SERVER_SNAPSHOT = "__server__";

function subscribeConsent(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(CONSENT_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CONSENT_CHANGE_EVENT, callback);
  };
}

function readConsentRaw(): string | null {
  try {
    return window.localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function parseConsentRecord(raw: string | null): CookieConsentRecord | null {
  if (!raw || raw === SERVER_SNAPSHOT) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CookieConsentRecord>;
    if (
      parsed.version === COOKIE_CONSENT_VERSION &&
      parsed.necessary === true &&
      typeof parsed.optional === "boolean" &&
      typeof parsed.updatedAt === "string"
    ) {
      return parsed as CookieConsentRecord;
    }
    return null;
  } catch {
    return null;
  }
}

function saveConsentRecord(optional: boolean): void {
  const record: CookieConsentRecord = {
    version: COOKIE_CONSENT_VERSION,
    necessary: true,
    optional,
    updatedAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, JSON.stringify(record));
    window.dispatchEvent(new Event(CONSENT_CHANGE_EVENT));
  } catch {
    // Ignore storage quota or privacy-mode failures safely.
  }
}

export function openCookiePreferences(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(OPEN_COOKIE_PREFERENCES_EVENT));
  }
}

export function CookiePreferencesButton({
  className = "text-ink-muted transition-colors hover:text-brand cursor-pointer text-left",
  label = "Cookie Preferences",
}: {
  className?: string;
  label?: string;
}) {
  return (
    <button type="button" onClick={openCookiePreferences} className={className}>
      {label}
    </button>
  );
}

export function CookieConsentBanner() {
  const rawConsent = useSyncExternalStore(subscribeConsent, readConsentRaw, () => SERVER_SNAPSHOT);
  const storedConsent = parseConsentRecord(rawConsent);
  const isHydrated = rawConsent !== SERVER_SNAPSHOT;

  const [manualOpen, setManualOpen] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const [optionalDraft, setOptionalDraft] = useState(false);

  useEffect(() => {
    const handleOpen = () => {
      const current = parseConsentRecord(readConsentRaw());
      setOptionalDraft(current?.optional ?? false);
      setCustomizing(true);
      setManualOpen(true);
    };
    window.addEventListener(OPEN_COOKIE_PREFERENCES_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_COOKIE_PREFERENCES_EVENT, handleOpen);
  }, []);

  if (!isHydrated) return null;

  const isVisible = manualOpen || storedConsent === null;
  if (!isVisible) return null;

  const closeAll = () => {
    setManualOpen(false);
    setCustomizing(false);
  };

  const handleAcceptAll = () => {
    saveConsentRecord(true);
    closeAll();
  };

  const handleRejectOptional = () => {
    saveConsentRecord(false);
    closeAll();
  };

  const handleSavePreferences = () => {
    saveConsentRecord(optionalDraft);
    closeAll();
  };

  return (
    <aside
      role="dialog"
      aria-label="Cookie and privacy preferences"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-line-strong bg-paper/[0.97] shadow-[0_-20px_50px_-20px_rgba(0,0,0,0.45)] backdrop-blur-md"
    >
      <div className="mx-auto max-w-[1380px] px-4 py-4 sm:px-8 lg:px-12">
        {!customizing ? (
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-3xl space-y-1">
              <p className="font-mono text-[0.65rem] uppercase tracking-[0.2em] text-brand">
                Cookie &amp; Privacy Governance
              </p>
              <p className="text-xs leading-relaxed text-ink-muted sm:text-sm">
                Eden Bounty uses strictly necessary HTTP-only cookies for secure authentication and OAuth PKCE
                verification. Optional tracking is disabled by default unless you choose to enable it. Read our{" "}
                <Link href="/cookie-policy" className="text-brand underline underline-offset-4">
                  Cookie Policy
                </Link>{" "}
                and{" "}
                <Link href="/privacy-policy" className="text-brand underline underline-offset-4">
                  Privacy Policy
                </Link>
                .
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setOptionalDraft(storedConsent?.optional ?? false);
                  setCustomizing(true);
                }}
                className="inline-flex min-h-10 cursor-pointer items-center gap-2 border border-line-strong bg-panel px-4 font-mono text-[0.68rem] uppercase tracking-[0.16em] text-ink transition-colors hover:border-brand hover:text-brand"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Customize</span>
              </button>
              <button
                type="button"
                onClick={handleRejectOptional}
                className="inline-flex min-h-10 cursor-pointer items-center border border-line-strong bg-panel px-4 font-mono text-[0.68rem] uppercase tracking-[0.16em] text-ink transition-colors hover:border-brand hover:text-brand"
              >
                Reject Optional
              </button>
              <button
                type="button"
                onClick={handleAcceptAll}
                className="inline-flex min-h-10 cursor-pointer items-center bg-brand px-5 font-mono text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-brand-ink transition-colors hover:bg-brand-hover"
              >
                Accept All
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-mono text-[0.65rem] uppercase tracking-[0.2em] text-brand">
                  Customize Cookie Preferences
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  Manage optional storage preferences. Strictly necessary cookies remain active to preserve sign-in,
                  CSRF protection, and OAuth security.
                </p>
              </div>
              {storedConsent && (
                <button
                  type="button"
                  onClick={closeAll}
                  aria-label="Close cookie preferences"
                  className="cursor-pointer p-1.5 text-ink-subtle transition-colors hover:text-ink"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex items-start justify-between gap-4 border border-line bg-panel p-3.5">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                    <ShieldCheck className="h-4 w-4 text-brand" aria-hidden="true" />
                    <span>Strictly Necessary</span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-ink-subtle">
                    Session cookies (<code className="font-mono">eb_*_session</code>), OAuth PKCE (
                    <code className="font-mono">eb_google_pkce</code>), theme preference, and consent state.
                  </p>
                </div>
                <span className="shrink-0 font-mono text-[0.62rem] uppercase tracking-wider text-brand">
                  Always Active
                </span>
              </div>

              <label className="flex cursor-pointer items-start justify-between gap-4 border border-line bg-panel p-3.5">
                <div className="space-y-1">
                  <span className="block text-xs font-semibold text-ink">Optional Analytics &amp; Insights</span>
                  <p className="text-[11px] leading-relaxed text-ink-subtle">
                    Currently no optional third-party analytics or advertising trackers are active on this site.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={optionalDraft}
                  onChange={(e) => setOptionalDraft(e.target.checked)}
                  aria-label="Enable optional cookies"
                  className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded-[2px] border-line-strong text-brand focus:ring-brand"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line pt-3">
              <button
                type="button"
                onClick={handleRejectOptional}
                className="inline-flex min-h-10 cursor-pointer items-center border border-line-strong bg-panel px-4 font-mono text-[0.68rem] uppercase tracking-[0.16em] text-ink transition-colors hover:border-brand hover:text-brand"
              >
                Reject Optional
              </button>
              <button
                type="button"
                onClick={handleAcceptAll}
                className="inline-flex min-h-10 cursor-pointer items-center border border-line-strong bg-panel px-4 font-mono text-[0.68rem] uppercase tracking-[0.16em] text-ink transition-colors hover:border-brand hover:text-brand"
              >
                Accept All
              </button>
              <button
                type="button"
                onClick={handleSavePreferences}
                className="inline-flex min-h-10 cursor-pointer items-center bg-brand px-5 font-mono text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-brand-ink transition-colors hover:bg-brand-hover"
              >
                Save Preferences
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
