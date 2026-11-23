import type { Metadata } from "next";
import { Suspense } from "react";
import { PortalAuthProvider } from "@/context/PortalAuthContext";
import { InvestorDashboardShell } from "@/components/portal/InvestorDashboardShell";
import { Loader2 } from "lucide-react";

export const metadata: Metadata = {
  title: "Investor Portal — EDEN BOUNTY",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default function InvestorPortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <PortalAuthProvider area="investor">
      <Suspense
        fallback={
          <div className="flex min-h-dvh items-center justify-center text-ink bg-paper">
            <Loader2 className="h-6 w-6 animate-spin text-brand" />
          </div>
        }
      >
        <InvestorDashboardShell>{children}</InvestorDashboardShell>
      </Suspense>
    </PortalAuthProvider>
  );
}
