import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Completing Sign In",
  description: "Completing secure account sign-in with Eden Bounty.",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
};

export default function GoogleCallbackLayout({ children }: { children: React.ReactNode }) {
  return children;
}
