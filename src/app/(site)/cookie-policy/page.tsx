import { LegalDocument, type LegalSection } from "@/components/site/LegalDocument";
import { CookiePreferencesButton } from "@/components/site/CookieConsentBanner";
import { StructuredData } from "@/components/seo/StructuredData";
import { createPageMetadata, webPageStructuredData } from "@/lib/seo";

const seo = {
  title: "Cookie Policy",
  description:
    "Exact cookies and browser storage used by EDEN BOUNTY Sdn. Bhd. for authentication, OAuth PKCE security, theme preferences, and consent management.",
  path: "/cookie-policy",
};

export const metadata = createPageMetadata(seo);

const sections: LegalSection[] = [
  {
    id: "overview",
    title: "How Eden Bounty Uses Cookies & Browser Storage",
    body: (
      <p>
        Eden Bounty uses only strictly necessary authentication/security cookies and minimal functional browser storage.
        We do <strong>not</strong> deploy third-party advertising cookies, behavioral tracking pixels, or third-party
        analytics scripts.
      </p>
    ),
  },
  {
    id: "cookies-table",
    title: "First-Party Cookies Set by Our Backend",
    body: (
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-line text-ink">
              <th className="py-2.5 pr-4 font-mono uppercase tracking-wider">Cookie Name</th>
              <th className="py-2.5 pr-4 font-mono uppercase tracking-wider">Category</th>
              <th className="py-2.5 pr-4 font-mono uppercase tracking-wider">Purpose</th>
              <th className="py-2.5 font-mono uppercase tracking-wider">Attributes / Duration</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            <tr>
              <td className="py-2.5 pr-4 font-mono text-ink">eb_admin_session</td>
              <td className="py-2.5 pr-4">Strictly Necessary</td>
              <td className="py-2.5 pr-4">Maintains authenticated administrator dashboard sessions.</td>
              <td className="py-2.5">HTTP-only, Secure (prod), SameSite; session lifetime</td>
            </tr>
            <tr>
              <td className="py-2.5 pr-4 font-mono text-ink">eb_customer_session</td>
              <td className="py-2.5 pr-4">Strictly Necessary</td>
              <td className="py-2.5 pr-4">Maintains authenticated customer portal sessions.</td>
              <td className="py-2.5">HTTP-only, Secure (prod), SameSite; session lifetime</td>
            </tr>
            <tr>
              <td className="py-2.5 pr-4 font-mono text-ink">eb_investor_session</td>
              <td className="py-2.5 pr-4">Strictly Necessary</td>
              <td className="py-2.5 pr-4">Maintains authenticated investor portal sessions.</td>
              <td className="py-2.5">HTTP-only, Secure (prod), SameSite; session lifetime</td>
            </tr>
            <tr>
              <td className="py-2.5 pr-4 font-mono text-ink">eb_google_pkce</td>
              <td className="py-2.5 pr-4">Strictly Necessary (Security)</td>
              <td className="py-2.5 pr-4">Binds Google OAuth PKCE verifier and state during sign-in callback.</td>
              <td className="py-2.5">HTTP-only, Secure (prod), SameSite=Lax; max 15 minutes (cleared on callback)</td>
            </tr>
          </tbody>
        </table>
      </div>
    ),
  },
  {
    id: "browser-storage",
    title: "Browser Local Storage Keys",
    body: (
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-line text-ink">
              <th className="py-2.5 pr-4 font-mono uppercase tracking-wider">Storage Key</th>
              <th className="py-2.5 pr-4 font-mono uppercase tracking-wider">Category</th>
              <th className="py-2.5 font-mono uppercase tracking-wider">Purpose</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            <tr>
              <td className="py-2.5 pr-4 font-mono text-ink">eb_theme</td>
              <td className="py-2.5 pr-4">Functional</td>
              <td className="py-2.5">Remembers your chosen dark or light interface theme.</td>
            </tr>
            <tr>
              <td className="py-2.5 pr-4 font-mono text-ink">eb_portal_logout_sync_*</td>
              <td className="py-2.5 pr-4">Strictly Necessary</td>
              <td className="py-2.5">Synchronizes portal logout events across open browser tabs.</td>
            </tr>
            <tr>
              <td className="py-2.5 pr-4 font-mono text-ink">eb_cookie_consent</td>
              <td className="py-2.5 pr-4">Strictly Necessary (Preference)</td>
              <td className="py-2.5">Stores your versioned cookie consent choice so the banner respects your selection.</td>
            </tr>
          </tbody>
        </table>
      </div>
    ),
  },
  {
    id: "manage-preferences",
    title: "Managing Your Cookie Preferences",
    body: (
      <>
        <p>
          Strictly necessary cookies cannot be disabled because they are required for secure sign-in, CSRF protection,
          and OAuth PKCE verification. You can review or update your optional cookie preferences at any time using the
          button below or the Cookie Preferences link in the site footer.
        </p>
        <div className="pt-2">
          <CookiePreferencesButton className="inline-flex h-10 cursor-pointer items-center border border-line-strong bg-panel px-4 font-mono text-xs uppercase tracking-[0.16em] text-ink transition-colors hover:border-brand hover:text-brand" />
        </div>
      </>
    ),
  },
];

export default function CookiePolicyPage() {
  return (
    <>
      <StructuredData data={webPageStructuredData(seo)} />
      <LegalDocument
        eyebrow="Privacy & Storage"
        title="Cookie Policy"
        intro="Transparent disclosure of the strictly necessary cookies and browser storage keys used by the Eden Bounty platform."
        lastUpdated="December 3, 2026 (Draft — pending publication)"
        sections={sections}
      />
    </>
  );
}
