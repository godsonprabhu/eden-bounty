import Link from "next/link";
import { Mail, MapPin, Clock, Building2, ArrowUpRight, ShieldCheck, ArrowRight } from "lucide-react";
import { siteConfig } from "@/config/site";

export const COMPANY = {
  legalName: "EDEN BOUNTY SDN. BHD.",
  ssm: "202501058702 (1660108-D)",
  email: "info@edenbounty.org",
  address: "MRI-1409, Sri Acappella, Jalan 13/33, Section 13, Shah Alam, 40100, Selangor, Malaysia",
  timezone: "Shah Alam, Selangor · UTC+8",
};

export function ContactCard() {
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(COMPANY.address)}`;

  return (
    <aside
      className="eb-frame relative overflow-hidden p-6 sm:p-8 space-y-6"
      aria-label="Official company contact details"
    >
      {/* Corner indicator */}
      <div className="absolute right-4 top-4 flex items-center gap-1.5 font-mono text-[10px] tracking-widest text-brand uppercase">
        <span className="h-1.5 w-1.5 rounded-full bg-brand animate-pulse" aria-hidden="true" />
        Official Desk
      </div>

      <div>
        <p className="eb-eyebrow">Corporate Headquarters</p>
        <h2 className="eb-display mt-2 text-2xl sm:text-3xl text-ink">
          {COMPANY.legalName}
        </h2>
        <div className="mt-2 inline-flex items-center gap-2 rounded-[2px] border border-line-strong bg-panel-2 px-2.5 py-1 font-mono text-xs text-ink-subtle">
          <Building2 className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
          <span>SSM {COMPANY.ssm}</span>
        </div>
      </div>

      <ul className="space-y-4 text-sm text-ink-muted border-t border-line pt-6">
        {/* Email */}
        <li className="flex items-start gap-3">
          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] border border-line bg-panel text-brand">
            <Mail className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="block font-mono text-[10px] uppercase tracking-wider text-ink-subtle">Commercial Email</span>
            <a
              href={`mailto:${COMPANY.email}`}
              className="mt-0.5 inline-block text-ink underline decoration-line-strong underline-offset-4 hover:text-brand hover:decoration-brand transition-colors break-all"
            >
              {COMPANY.email}
            </a>
          </div>
        </li>

        {/* Address */}
        <li className="flex items-start gap-3">
          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] border border-line bg-panel text-brand">
            <MapPin className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="block font-mono text-[10px] uppercase tracking-wider text-ink-subtle">Registered Address</span>
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="group mt-0.5 inline-flex items-start gap-1 text-ink underline decoration-line-strong underline-offset-4 hover:text-brand hover:decoration-brand transition-colors"
            >
              <address className="not-italic leading-relaxed">{COMPANY.address}</address>
              <ArrowUpRight className="mt-1 h-3.5 w-3.5 shrink-0 opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" aria-hidden="true" />
            </a>
          </div>
        </li>

        {/* Operating Hours / Timezone */}
        <li className="flex items-start gap-3">
          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] border border-line bg-panel text-brand">
            <Clock className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="block font-mono text-[10px] uppercase tracking-wider text-ink-subtle">Operating Timezone</span>
            <span className="mt-0.5 block text-ink leading-relaxed">{COMPANY.timezone}</span>
          </div>
        </li>
      </ul>

      {/* Governance & Commercial Note */}
      <div className="rounded-[2px] border border-line bg-panel-2 p-3.5 text-xs text-ink-subtle leading-relaxed space-y-1.5">
        <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-ink font-semibold">
          <ShieldCheck className="h-3.5 w-3.5 text-brand" aria-hidden="true" />
          <span>Commercial Governance Notice</span>
        </div>
        <p>
          Commercial quotations upon request, subject to review. Transaction terms are discussed and mutually agreed before proceeding. Direct business correspondence via official company email.
        </p>
      </div>

      {/* Quick Nav Links */}
      <div className="pt-2 space-y-2.5">
        <Link
          href="/rfq"
          className="group flex min-h-11 w-full items-center justify-between border border-line bg-panel px-4 py-2 text-xs font-heading font-semibold uppercase tracking-wider text-ink transition-colors hover:border-brand hover:text-brand"
        >
          <span>Multi-Stage RFQ Desk</span>
          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1 text-brand" aria-hidden="true" />
        </Link>
        <Link
          href="/services"
          className="group flex min-h-11 w-full items-center justify-between border border-line bg-panel px-4 py-2 text-xs font-heading font-semibold uppercase tracking-wider text-ink-muted transition-colors hover:border-line-strong hover:text-ink"
        >
          <span>View All Commercial Services</span>
          <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
        </Link>
      </div>
    </aside>
  );
}

export default ContactCard;
