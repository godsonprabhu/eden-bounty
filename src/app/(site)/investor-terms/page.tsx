import Link from "next/link";
import { LegalDocument, type LegalSection } from "@/components/site/LegalDocument";
import { StructuredData } from "@/components/seo/StructuredData";
import { siteConfig } from "@/config/site";
import { createPageMetadata, webPageStructuredData } from "@/lib/seo";

const seo = {
  title: "Investor Portal Terms",
  description:
    "Terms governing eligibility, confidentiality, non-redistribution, account security, and financial disclaimers for the EDEN BOUNTY Sdn. Bhd. Investor Portal.",
  path: "/investor-terms",
};

export const metadata = createPageMetadata(seo);

const sections: LegalSection[] = [
  {
    id: "eligibility",
    title: "Investor Portal Eligibility & Access",
    body: (
      <p>
        Access to the Eden Bounty Investor Portal is restricted to existing, verified, and administratively approved
        shareholders and authorized institutional stakeholders of {siteConfig.legalName}. Sign-in via corporate
        credentials or Google OAuth 2.0 does not create or grant investor status unless an approved investor account
        already exists.
      </p>
    ),
  },
  {
    id: "confidentiality",
    title: "Confidentiality of Non-Public Information",
    body: (
      <p>
        Financial highlights, statements, investor kits, dividend notices, meeting materials, and stakeholder updates
        made available inside the Investor Portal may contain confidential, non-public corporate or financial
        information intended solely for the authorized account holder.
      </p>
    ),
  },
  {
    id: "redistribution",
    title: "Restrictions on Redistribution",
    body: (
      <p>
        You must not copy, forward, publish, scrape, or redistribute Investor Portal documents, metrics, or private
        communications to unauthorized third parties without prior written authorization from {siteConfig.legalName},
        except where disclosure is required by law or to your professional legal/tax advisers under confidentiality.
      </p>
    ),
  },
  {
    id: "security",
    title: "Account Security Responsibilities",
    body: (
      <p>
        You must safeguard your Investor Portal password, linked Google account, and single-use password reset codes,
        and sign out from shared devices. Sessions are isolated per portal role and may be revoked across tabs or by
        central administration at any time if suspicious activity is detected.
      </p>
    ),
  },
  {
    id: "financial-disclaimer",
    title: "Investment Information & Financial Disclaimer",
    body: (
      <>
        <p>
          Portal content is provided strictly for stakeholder information and reporting transparency. Nothing in the
          Investor Portal constitutes financial, investment, legal, or tax advice, nor an offer or solicitation to buy
          or sell securities.
        </p>
        <p>
          Where any portal summary or schedule differs from executed shareholder agreements, subscription deeds,
          statutory filings, or Board resolutions, the official executed agreements and statutory records take precedence.
        </p>
      </>
    ),
  },
  {
    id: "ip-liability",
    title: "Intellectual Property, Liability & Governing Law",
    body: (
      <p>
        All Investor Portal materials remain the intellectual property of {siteConfig.legalName}. To the fullest extent
        permitted by Malaysian law, {siteConfig.legalName} disclaims liability for indirect or consequential loss arising
        from portal use, and these terms are governed by the laws of Malaysia alongside our general{" "}
        <Link href="/terms" className="text-brand underline underline-offset-4">
          Terms &amp; Conditions
        </Link>{" "}
        and{" "}
        <Link href="/privacy-policy" className="text-brand underline underline-offset-4">
          Privacy Policy
        </Link>
        .
      </p>
    ),
  },
];

export default function InvestorTermsPage() {
  return (
    <>
      <StructuredData data={webPageStructuredData(seo)} />
      <LegalDocument
        eyebrow="Stakeholder Governance"
        title="Investor Portal Terms"
        intro="Access conditions, confidentiality obligations, and financial disclaimers applicable to authorized Eden Bounty Investor Portal users."
        lastUpdated="December 3, 2026 (Draft — pending publication)"
        sections={sections}
      />
    </>
  );
}
