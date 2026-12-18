import Link from "next/link";
import { LegalDocument, type LegalSection } from "@/components/site/LegalDocument";
import { StructuredData } from "@/components/seo/StructuredData";
import { siteConfig } from "@/config/site";
import { createPageMetadata, webPageStructuredData } from "@/lib/seo";

const seo = {
  title: "Terms & Conditions",
  description:
    "Terms and conditions governing use of the EDEN BOUNTY Sdn. Bhd. website, customer accounts, commercial enquiries, intellectual property, and liability under Malaysian law.",
  path: "/terms",
};

export const metadata = createPageMetadata(seo);

const sections: LegalSection[] = [
  {
    id: "acceptance",
    title: "Website Usage & Acceptance",
    body: (
      <p>
        By accessing or using this website operated by {siteConfig.legalName} (SSM {siteConfig.contact.registrationNumber}),
        you agree to comply with these Terms &amp; Conditions and all applicable Malaysian laws. If you access the
        Investor Portal, the{" "}
        <Link href="/investor-terms" className="text-brand underline underline-offset-4">
          Investor Portal Terms
        </Link>{" "}
        also apply.
      </p>
    ),
  },
  {
    id: "acceptable-use",
    title: "Acceptable Use",
    body: (
      <ul className="list-disc space-y-1.5 pl-5">
        <li>You must not attempt to bypass authentication, CSRF protections, rate limits, or role boundaries.</li>
        <li>You must not probe, scan, disrupt, or upload malicious files or automated scraping traffic to the platform.</li>
        <li>You must provide accurate business and contact information when submitting enquiries or registering an account.</li>
      </ul>
    ),
  },
  {
    id: "accounts",
    title: "Account Registration & Security",
    body: (
      <p>
        You are responsible for maintaining the confidentiality of your password, email verification links, OTP codes,
        and linked Google credentials, and for all activity occurring under your account. Notify{" "}
        <a href={`mailto:${siteConfig.contact.email}`} className="text-brand underline underline-offset-4">
          {siteConfig.contact.email}
        </a>{" "}
        promptly if you suspect unauthorized access.
      </p>
    ),
  },
  {
    id: "commercial-disclaimers",
    title: "Customer & Commercial Enquiry Disclaimers",
    body: (
      <p>
        Product descriptions, service specifications, and indicative commercial information on this website are provided
        for general business reference only and do not constitute a binding offer. Submitting a Request for Quotation
        (RFQ) or contact enquiry does not form a contract; all wholesale transactions are governed exclusively by formal
        written quotations and executed commercial agreements.
      </p>
    ),
  },
  {
    id: "ip",
    title: "Intellectual Property",
    body: (
      <p>
        All trademarks, brand marks, text, layouts, graphics, and documentation on this website are the property of{" "}
        {siteConfig.legalName} or its licensors and may not be reproduced, modified, or redistributed without prior
        written consent.
      </p>
    ),
  },
  {
    id: "availability",
    title: "Service Availability",
    body: (
      <p>
        We may update, suspend, or withdraw any part of this website or its portal features for maintenance, security,
        or operational reasons without prior notice and without liability for temporary unavailability.
      </p>
    ),
  },
  {
    id: "liability",
    title: "Limitation of Liability",
    body: (
      <p>
        To the maximum extent permitted by Malaysian law, {siteConfig.legalName} excludes all implied warranties and
        shall not be liable for any indirect, incidental, consequential, or commercial loss arising from your use of, or
        inability to use, this website or reliance on general website content.
      </p>
    ),
  },
  {
    id: "suspension",
    title: "Account Suspension & Termination",
    body: (
      <p>
        We reserve the right to suspend, archive, or terminate any user account or access right where we reasonably
        believe there has been a breach of these terms, a security risk, inaccurate registration data, or unauthorized
        activity.
      </p>
    ),
  },
  {
    id: "governing-law",
    title: "Amendments & Governing Law",
    body: (
      <p>
        We may amend these Terms &amp; Conditions from time to time by publishing the updated text on this page. These
        terms are governed by and construed in accordance with the laws of Malaysia, and any disputes shall be subject
        to the exclusive jurisdiction of the courts of Malaysia.
      </p>
    ),
  },
];

export default function TermsPage() {
  return (
    <>
      <StructuredData data={webPageStructuredData(seo)} />
      <LegalDocument
        eyebrow="Legal & Governance"
        title="Terms & Conditions"
        intro="Rules and commercial terms governing use of the EDEN BOUNTY Sdn. Bhd. website, customer accounts, and enquiry services."
        lastUpdated="December 3, 2026 (Draft — pending publication)"
        sections={sections}
      />
    </>
  );
}
