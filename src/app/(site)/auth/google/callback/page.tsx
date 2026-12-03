"use client";

import React, { useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Loader2, AlertCircle, CheckCircle2, ArrowRight } from "lucide-react";
import { BrandMark } from "@/components/site/primitives";
import { SeaContours } from "@/components/site/SeaContours";
import { api, ApiError } from "@/lib/api";

function GoogleCallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [status, setStatus] = useState<"processing" | "success" | "error">("processing");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [redirectPath, setRedirectPath] = useState<string>("/account");

  useEffect(() => {
    let isMounted = true;

    async function handleExchange() {
      const error = searchParams.get("error");
      const errorDescription = searchParams.get("error_description");

      if (error) {
        if (!isMounted) return;
        setStatus("error");
        setErrorMessage(
          errorDescription ||
            (error === "access_denied"
              ? "Google authentication was cancelled."
              : `Google authentication failed: ${error}`)
        );
        return;
      }

      const code = searchParams.get("code");
      const state = searchParams.get("state");

      if (!code || !state) {
        if (!isMounted) return;
        setStatus("error");
        setErrorMessage("Missing Google authorization parameters (code or state).");
        return;
      }

      try {
        const res = await api<{
          user: { role: string; email: string; full_name: string };
          csrf_token: string;
          account_type: string;
          redirect_to: string;
        }>("/auth/google/callback", {
          method: "POST",
          body: { code, state },
        });

        if (!isMounted) return;

        if (res.account_type !== "CUSTOMER") {
          setStatus("error");
          setErrorMessage("Google sign-in is only available for customer accounts.");
          return;
        }

        const target = res.redirect_to === "/account" ? "/account" : "/account";

        setStatus("success");
        setRedirectPath(target);

        // Immediate forward to authorized portal
        setTimeout(() => {
          if (isMounted) {
            router.replace(target);
          }
        }, 800);
      } catch (err: unknown) {
        if (!isMounted) return;
        setStatus("error");
        if (err instanceof ApiError) {
          setErrorMessage(err.detail || "Failed to authenticate with Google.");
        } else {
          setErrorMessage("Unable to complete Google authentication. Please try again.");
        }
      }
    }

    handleExchange();

    return () => {
      isMounted = false;
    };
  }, [searchParams, router]);

  return (
    <div className="eb-glass w-full max-w-md rounded-[2px] border border-line p-8 shadow-xl">
      <div className="flex flex-col items-center text-center">
        <BrandMark className="h-10 w-10 text-ink mb-4" />

        {status === "processing" && (
          <div className="space-y-4 py-4">
            <Loader2 className="h-8 w-8 animate-spin text-brand mx-auto" />
            <div>
              <h2 className="eb-display text-xl text-ink">Verifying Google Identity</h2>
              <p className="mt-1 text-xs text-ink-muted">
                Establishing your secure enterprise session…
              </p>
            </div>
          </div>
        )}

        {status === "success" && (
          <div className="space-y-4 py-4">
            <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto" />
            <div>
              <h2 className="eb-display text-xl text-ink">Authentication Confirmed</h2>
              <p className="mt-1 text-xs text-ink-muted">Redirecting to your dashboard…</p>
            </div>
            <Link
              href={redirectPath}
              className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-brand font-semibold hover:underline pt-2"
            >
              <span>Continue manually</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        )}

        {status === "error" && (
          <div className="space-y-4 py-4 text-left w-full">
            <div className="flex items-start gap-2.5 rounded-[2px] border border-[#FCA5A5] bg-[#FEF2F2]/90 p-3.5 text-xs text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#1A0A0C]/80 dark:text-[#F87171]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <div className="pt-2 flex flex-col gap-2">
              <Link
                href="/login"
                className="flex items-center justify-center gap-2 bg-brand text-brand-ink py-2.5 px-4 text-xs font-semibold uppercase tracking-wider rounded-[2px] hover:bg-brand-hover transition-colors"
              >
                <span>Return to Sign In</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                href="/register"
                className="text-center text-xs text-ink-subtle hover:text-ink underline underline-offset-4 py-1"
              >
                Register an account instead
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function GoogleCallbackPage() {
  return (
    <section className="relative isolate flex min-h-[100dvh] items-center justify-center overflow-hidden px-4 pb-16 pt-28 sm:px-8 sm:pt-32">
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
        <SeaContours />
      </div>

      <Suspense
        fallback={
          <div className="eb-glass flex min-h-[300px] w-full max-w-md items-center justify-center rounded-[2px] border border-line p-8">
            <Loader2 className="h-6 w-6 animate-spin text-brand" />
          </div>
        }
      >
        <GoogleCallbackContent />
      </Suspense>
    </section>
  );
}
