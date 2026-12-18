import Link from "next/link";
import type { ReactNode } from "react";
import { PageHero } from "@/components/site/PageHero";
import { Shell } from "@/components/site/primitives";
import { siteConfig } from "@/config/site";

export interface LegalSection {
  id: string;
  title: string;
  body: ReactNode;
}

interface LegalDocumentProps {
  eyebrow: string;
  title: string;
  intro: string;
  lastUpdated: string;
  sections: LegalSection[];
}

const LEGAL_LINKS = [
  { href: "/privacy-policy", label: "Privacy Policy" },
  { href: "/terms", label: "Terms & Conditions" },
  { href: "/cookie-policy", label: "Cookie Policy" },
  { href: "/investor-terms", label: "Investor Terms" },
];

export function LegalDocument({ eyebrow, title, intro, lastUpdated, sections }: LegalDocumentProps) {
  return (
    <>
      <PageHero eyebrow={eyebrow} title={title} intro={intro} />

      <section className="eb-section border-b border-line bg-paper-2">
        <Shell>
          <div className="grid gap-12 lg:grid-cols-12">
            <aside className="lg:col-span-4">
              <div className="eb-frame space-y-6 p-6 lg:sticky lg:top-28">
                <div>
                  <p className="eb-eyebrow">Document metadata</p>
                  <p className="mt-2 font-mono text-xs text-ink-muted">Last updated: {lastUpdated}</p>
                  <p className="mt-1 font-mono text-xs text-ink-subtle">
                    {siteConfig.legalName} · SSM {siteConfig.contact.registrationNumber}
                  </p>
                </div>

                <div className="border-t border-line pt-5">
                  <p className="eb-eyebrow">On this page</p>
                  <ul className="mt-3 space-y-2 text-xs">
                    {sections.map((s) => (
                      <li key={s.id}>
                        <a href={`#${s.id}`} className="text-ink-muted transition-colors hover:text-brand">
                          {s.title}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="border-t border-line pt-5">
                  <p className="eb-eyebrow">Legal documents</p>
                  <ul className="mt-3 space-y-2 text-xs">
                    {LEGAL_LINKS.map((l) => (
                      <li key={l.href}>
                        <Link href={l.href} className="text-ink-muted transition-colors hover:text-brand">
                          {l.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </aside>

            <div className="space-y-8 lg:col-span-8">
              {sections.map((section, idx) => (
                <article key={section.id} id={section.id} className="eb-glass scroll-mt-28 p-6 sm:p-8">
                  <p className="font-mono text-[0.65rem] uppercase tracking-[0.2em] text-brand">
                    {String(idx + 1).padStart(2, "0")}
                  </p>
                  <h2 className="mt-2 text-xl font-semibold text-ink sm:text-2xl">{section.title}</h2>
                  <div className="mt-4 space-y-3 text-sm leading-relaxed text-ink-muted">{section.body}</div>
                </article>
              ))}
            </div>
          </div>
        </Shell>
      </section>
    </>
  );
}
