import type { Metadata } from "next";
import { ContactHeroScene } from "@/components/contact/ContactHeroScene";

export const metadata: Metadata = {
  title: "Contact Us | EDEN BOUNTY Sdn. Bhd.",
  description:
    "Direct corporate contact desk for EDEN BOUNTY SDN. BHD. in Shah Alam, Selangor, Malaysia. Connect with our corporate team or submit an inquiry online.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return (
    <main className="min-h-screen w-full bg-paper">
      <ContactHeroScene />
    </main>
  );
}
