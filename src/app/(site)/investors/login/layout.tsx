import type { Metadata } from "next";
import { Suspense } from "react";
import { Loader2 } from "lucide-react";

export const metadata: Metadata = {
  title: "Investor Login",
  description: "Secure sign-in for existing EDEN BOUNTY investors.",
  alternates: { canonical: "/investors/login" },
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
};

export default function InvestorLoginLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center text-ink bg-paper">
          <Loader2 className="h-6 w-6 animate-spin text-brand" />
        </div>
      }
    >
      {children}
    </Suspense>
  );
}
