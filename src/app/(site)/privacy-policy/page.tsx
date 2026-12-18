import Link from "next/link";
import { LegalDocument, type LegalSection } from "@/components/site/LegalDocument";
import { StructuredData } from "@/components/seo/StructuredData";
import { siteConfig } from "@/config/site";
import { createPageMetadata, webPageStructuredData } from "@/lib/seo";

const seo = {
  title: "Privacy Policy",
  description:
    "How EDEN BOUNTY Sdn. Bhd. collects, processes, stores, and protects personal data across its website, commercial enquiries, customer portal, investor portal, and Google OAuth sign-in under Malaysian PDPA 2010 principles.",
  path: "/privacy-policy",
};

export const metadata = createPageMetadata(seo);

const sections: LegalSection[] = [
  {
    id: "scope",
    title: "Scope & Data Controller",
    body: (
      <>
        <p>
          This Privacy Policy explains how {siteConfig.legalName} (SSM {siteConfig.contact.registrationNumber}), located at{" "}
          {siteConfig.contact.address}, collects, uses, discloses, and protects personal data in accordance with the
          Personal Data Protection Act 2010 (PDPA) of Malaysia.
        </p>
        <p>
          This policy applies to visitors to our public website, prospective and existing commercial customers, registered
          portal users, and authorized investors accessing the Eden Bounty Investor Portal.
        </p>
      </>
    ),
  },
  {
    id: "data-collected",
    title: "Personal Data We Collect",
    body: (
      <>
        <p>Depending on how you interact with Eden Bounty, we collect and process the following categories of data:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Website Visitors:</strong> Technical request metadata (such as IP address and browser user-agent
            headers) processed for security, rate limiting, and availability, as well as theme and cookie consent
            preferences stored in your browser.
          </li>
          <li>
            <strong>Customer Enquiries &amp; Commercial Information:</strong> Business name, contact person name, corporate
            email address, telephone number, country, commodity/service requirements, quotation notes, and order/shipment
            correspondence submitted via our Request for Quotation (RFQ), Contact, or Customer Portal workflows.
          </li>
          <li>
            <strong>Account &amp; Authentication Data:</strong> Full name, email address, account role (customer, investor,
            or administrator), email verification status, hashed credentials (Argon2id), single-use OTP/reset token
            digests, session identifiers, and account status metadata.
          </li>
          <li>
            <strong>Investor Information &amp; Records:</strong> Verified investor identity details, investor alert
            subscription preferences, submitted investor inquiries/comments, and authorized investor kit documents or
            dividend records assigned to your account.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "google-oauth",
    title: "Google OAuth 2.0 Sign-In Data",
    body: (
      <>
        <p>
          When you choose to sign in using Google OAuth 2.0, we request only the standard OpenID Connect scopes{" "}
          <code className="font-mono text-xs text-ink">openid</code>,{" "}
          <code className="font-mono text-xs text-ink">email</code>, and{" "}
          <code className="font-mono text-xs text-ink">profile</code>. From Google&apos;s verified ID token, we process
          your verified email address, Google account subject identifier (<code className="font-mono text-xs text-ink">sub</code>),
          and display name solely to authenticate you and associate your login with your authorized Eden Bounty account.
        </p>
        <p>
          For the Investor Portal, Google OAuth sign-in is restricted to existing, active, verified, and administratively
          approved investor accounts. We do not access your Gmail messages, contacts, calendar, or Google Drive files,
          and we do not use Google user data for advertising or third-party data brokering.
        </p>
      </>
    ),
  },
  {
    id: "security-logs",
    title: "IP Addresses, Security Logs & Audit History",
    body: (
      <p>
        We record security and operational audit events (such as sign-in attempts, failed authentication throttling,
        password resets, role/account updates, and investor inquiry submissions) together with originating IP addresses
        and timestamps to protect accounts against unauthorized access, brute-force attacks, and fraud. Sensitive secrets
        such as passwords, OTP codes, and session tokens are never written to application logs in plaintext.
      </p>
    ),
  },
  {
    id: "cookies-storage",
    title: "Cookies & Browser Storage",
    body: (
      <p>
        We use strictly necessary HTTP-only session and OAuth security cookies together with minimal functional browser
        storage. Full details of every cookie and storage key are set out in our{" "}
        <Link href="/cookie-policy" className="text-brand underline underline-offset-4">
          Cookie Policy
        </Link>
        .
      </p>
    ),
  },
  {
    id: "processors",
    title: "Infrastructure & Third-Party Service Providers",
    body: (
      <>
        <p>
          To operate the platform reliably and securely, personal data may be processed by the following service providers
          solely on our instructions or for authentication/delivery purposes:
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li><strong>Vercel</strong> — Frontend web application hosting and edge delivery.</li>
          <li><strong>Render</strong> — Backend API application hosting.</li>
          <li><strong>Supabase</strong> — Managed PostgreSQL database hosting.</li>
          <li><strong>Resend</strong> — Transactional email and OTP/notification delivery.</li>
          <li><strong>Google</strong> — OAuth 2.0 / OpenID Connect identity authentication when initiated by you.</li>
        </ul>
      </>
    ),
  },
  {
    id: "retention-security",
    title: "Data Retention & Security Measures",
    body: (
      <p>
        We retain personal data only for as long as required to administer your account, respond to commercial enquiries,
        maintain investor communications, enforce security audit trails, or comply with applicable Malaysian statutory
        and regulatory obligations. Access to customer, investor, and administrative portals is separated by role,
        protected over HTTPS, and guarded by HTTP-only session cookies and CSRF controls.
      </p>
    ),
  },
  {
    id: "rights-contact",
    title: "Your Rights, Consent Withdrawal & Contact",
    body: (
      <>
        <p>
          Subject to the PDPA 2010 and applicable law, you may request access to, correction of, or deletion of your
          personal data, or withdraw consent for optional communications (such as Investor Alert email subscriptions).
        </p>
        <p>
          To exercise your rights or raise a privacy grievance, contact us directly at{" "}
          <a href={`mailto:${siteConfig.contact.email}`} className="text-brand underline underline-offset-4">
            {siteConfig.contact.email}
          </a>{" "}
          or write to our registered office at {siteConfig.contact.address}.
        </p>
      </>
    ),
  },
];

export default function PrivacyPolicyPage() {
  return (
    <>
      <StructuredData data={webPageStructuredData(seo)} />
      <LegalDocument
        eyebrow="Legal & Governance"
        title="Privacy Policy"
        intro="How EDEN BOUNTY Sdn. Bhd. collects, uses, and safeguards personal data across our public website, commercial enquiries, and stakeholder portals."
        lastUpdated="December 3, 2026 (Draft — pending publication)"
        sections={sections}
      />
    </>
  );
}
