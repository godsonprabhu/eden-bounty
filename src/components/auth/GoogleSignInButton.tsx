"use client";

import React, { useState } from "react";
import { Loader2, AlertCircle, Info, X } from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

interface GoogleSignInButtonProps {
  role?: "CUSTOMER" | "INVESTOR";
  label?: string;
  className?: string;
}

export function GoogleSignInButton({
  role = "CUSTOMER",
  label = "Continue with Google",
  className,
}: GoogleSignInButtonProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [unconfiguredNotice, setUnconfiguredNotice] = useState<string | null>(null);

  const handleClick = async () => {
    if (isLoading) return;
    setIsLoading(true);
    setUnconfiguredNotice(null);

    try {
      const res = await api<{
        configured: boolean;
        url: string | null;
        message: string | null;
      }>(`/auth/google/url?role=${role}`);

      if (res.configured && res.url) {
        window.location.href = res.url;
      } else {
        setUnconfiguredNotice(
          res.message ||
            "Google Workspace Single Sign-On requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to be configured in your environment. Setup instructions are documented in the Deployment Guide."
        );
        setIsLoading(false);
      }
    } catch {
      setUnconfiguredNotice(
        "Unable to connect to Google OAuth service at this time. Please use email credentials or try again later."
      );
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full space-y-2">
      <button
        type="button"
        onClick={handleClick}
        disabled={isLoading}
        aria-busy={isLoading}
        className={cn(
          "group relative flex min-h-[3.1rem] w-full cursor-pointer items-center justify-center gap-3 rounded-[2px] border border-line bg-panel-2 px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-ink transition-all duration-200 hover:border-brand hover:bg-panel hover:text-brand hover:shadow-sm active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60",
          className
        )}
      >
        {isLoading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin text-brand" />
            <span>Connecting to Google…</span>
          </>
        ) : (
          <>
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            <span>{label}</span>
          </>
        )}
      </button>

      {unconfiguredNotice && (
        <div
          role="status"
          className="relative flex items-start gap-2.5 rounded-[2px] border border-brand/40 bg-panel-2 p-3 text-[11px] text-ink-muted animate-in fade-in duration-200"
        >
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
          <div className="flex-1 space-y-1">
            <span className="font-semibold text-ink block">Google Workspace SSO Notice</span>
            <p className="leading-relaxed">{unconfiguredNotice}</p>
          </div>
          <button
            type="button"
            onClick={() => setUnconfiguredNotice(null)}
            className="text-ink-subtle hover:text-ink p-1 -mr-1 -mt-1 cursor-pointer"
            aria-label="Dismiss notice"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
