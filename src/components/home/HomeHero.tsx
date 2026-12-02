import { HeroOcean } from "@/components/hero/HeroOcean";
import { ButtonLink, RevealWords, Shell } from "@/components/site/primitives";
import { siteConfig } from "@/config/site";

export function HomeHero() {
  return (
    <section className="relative isolate flex min-h-[max(100dvh,680px)] flex-col overflow-hidden bg-paper" aria-labelledby="hero-title">
      <HeroOcean />

      {/* Legibility scrims */}
      <div
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgb(var(--eb-scrim)/0.9)_0%,rgb(var(--eb-scrim)/0.55)_38%,transparent_62%)] md:bg-[linear-gradient(90deg,rgb(var(--eb-scrim)/0.94)_0%,rgb(var(--eb-scrim)/0.7)_30%,rgb(var(--eb-scrim)/0)_58%)]"
        aria-hidden="true"
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-[linear-gradient(180deg,rgb(var(--eb-scrim)/0.85),transparent)]" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-[linear-gradient(0deg,rgb(var(--eb-scrim)/0.92),transparent)]" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_220px_rgba(0,0,0,0.45)] dark:shadow-[inset_0_0_260px_rgba(0,0,0,0.85)]" aria-hidden="true" />
      <div className="eb-grain" aria-hidden="true" />

      {/* Hairline layout grid */}
      <div className="pointer-events-none absolute inset-0 hidden lg:block" aria-hidden="true">
        <Shell className="relative h-full">
          <span className="absolute inset-y-0 left-12 w-px bg-ink/8" />
          <span className="absolute inset-y-0 right-12 w-px bg-ink/8" />
        </Shell>
      </div>

      <div className="relative z-10 flex flex-1 flex-col">
        <Shell className="flex flex-1 flex-col justify-start pb-[34vh] pt-28 sm:pt-40 md:pb-16 lg:justify-center lg:pb-0 lg:pt-24">
          <div className="max-w-[640px]">
            <p className="eb-eyebrow flex items-center gap-3 whitespace-nowrap">
              Wholesale trading<span className="max-sm:hidden"> · Malaysia</span>
            </p>

            <h1 id="hero-title" className="eb-display mt-7 text-[clamp(3rem,7.4vw,6.6rem)] text-ink">
              <RevealWords text="Wholesale trade," />{" "}
              <em className="text-brand">
                <RevealWords text="steered with" />
              </em>{" "}
              <RevealWords text="precision." />
            </h1>

            <p className="mt-7 max-w-[30rem] text-base leading-relaxed text-ink-muted sm:text-lg">
              {siteConfig.legalName} is a Malaysia-based wholesale trading and business solutions company,
              coordinating commercial enquiries across its trading services under documented, mutually agreed terms.
            </p>

            <div className="mt-10 flex flex-wrap items-center gap-4">
              <ButtonLink href="/rfq">Start a trade enquiry</ButtonLink>
              <ButtonLink href="/services" variant="ghost">
                Explore services
              </ButtonLink>
            </div>
          </div>
        </Shell>

        {/* Supporting company information */}
        <div className="relative border-t border-ink/10">
          <Shell>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-5 py-6 sm:py-7 md:grid-cols-4">
              {[
                ["Registered entity", siteConfig.legalName],
                ["SSM registration", siteConfig.contact.registrationNumber ?? "—"],
                ["Head office", "Shah Alam, Selangor"],
                ["Commercial channel", siteConfig.contact.email],
              ].map(([k, v]) => (
                <div key={k} className="min-w-0">
                  <dt className="font-mono text-[0.6rem] uppercase tracking-[0.22em] text-ink-subtle">{k}</dt>
                  <dd className="mt-1.5 truncate text-sm text-ink" title={v}>
                    {v}
                  </dd>
                </div>
              ))}
            </dl>
          </Shell>
        </div>
      </div>
    </section>
  );
}
