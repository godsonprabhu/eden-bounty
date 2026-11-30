import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create an Account",
  description: "Create a customer or investor account with Eden Bounty.",
  robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
};

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return children;
}
