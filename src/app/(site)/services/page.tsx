import { PageHero } from "@/components/site/PageHero";
import { SectionHeader, Shell } from "@/components/site/primitives";
import { ServiceCard } from "@/components/site/ServiceCard";
import { CtaBand } from "@/components/site/CtaBand";
import { businessDivisions } from "@/data/divisions";
import { divisionClusters } from "@/data/operations";
import type { DivisionItem } from "@/types";
import { createPageMetadata, webPageStructuredData } from "@/lib/seo";
import { StructuredData } from "@/components/seo/StructuredData";

export const dynamic = "force-dynamic";

const servicesSeo = {
  title: "Wholesale Trading Services",
  description:
    "Explore Eden Bounty's active commercial services, including mineral water, scrap trading, construction, petroleum products, furnace oil and drone solutions.",
  path: "/services",
};

export const metadata = createPageMetadata(servicesSeo);

async function getServices(): Promise<DivisionItem[]> {
  try {
    const res = await fetch("http://127.0.0.1:8000/api/v1/public/services", {
      cache: "no-store",
    });
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json.data) && json.data.length > 0) {
        return json.data
          .filter((s: { is_active: boolean }) => s.is_active)
          .map((s: {
            id: string;
            code?: string | null;
            name: string;
            sector?: string | null;
            accent_color?: string | null;
            description: string;
            scope_focus?: string | null;
            image: string;
            images?: string[] | null;
            highlights?: string[] | null;
            capabilities?: string[] | null;
            specifications?: { label: string; value: string }[] | null;
            applications?: string[] | null;
            product_offerings?: string[] | null;
            packaging_options?: string[] | null;
            target_customers?: string[] | null;
            display_order?: number;
            is_active?: boolean;
          }) => ({
            id: s.id,
            code: s.code || `EB-DIV-${s.display_order || 1}`,
            name: s.name,
            sector: s.sector || "Commercial Service",
            accentColor: s.accent_color || "#0284C7",
            description: s.description,
            scopeFocus: s.scope_focus || "",
            image: s.image,
            images: s.images && s.images.length > 0 ? s.images : [s.image],
            href: `/services/${s.id}`,
            highlights: s.highlights || [],
            capabilities: s.capabilities || [],
            specifications: s.specifications || [],
            applications: s.applications || [],
            productOfferings: s.product_offerings || [],
            packagingOptions: s.packaging_options || [],
            targetCustomers: s.target_customers || [],
            active: s.is_active ?? true,
          }));
      }
    }
  } catch {
    // fallback
  }
  return businessDivisions.filter((d) => d.active !== false);
}

export default async function ServicesPage() {
  const services = await getServices();

  return (
    <>
      <StructuredData data={webPageStructuredData(servicesSeo)} />
      <PageHero
        eyebrow="Services"
        title="Commercial services."
        intro="EDEN BOUNTY Sdn. Bhd. organises its wholesale activities into commercial services. Commercial terms are provided upon formal enquiry."
      >
        <div className="mt-12 flex flex-wrap gap-2">
          {divisionClusters.map((c) => (
            <span
              key={c.code}
              className="border border-line-strong px-3 py-1.5 font-mono text-[0.66rem] uppercase tracking-[0.18em] text-ink-muted"
            >
              {c.category}
            </span>
          ))}
        </div>
      </PageHero>

      <section className="eb-section border-b border-line" aria-labelledby="services-heading">
        <Shell>
          <div className="mb-12">
            <SectionHeader
              eyebrow="Commercial services"
              title="All commercial services."
              intro="Select any service to view full technical scope, commercial capabilities, and initiate a locked enquiry."
            />
          </div>
          <h2 id="services-heading" className="sr-only">
            All commercial services
          </h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {services.map((d, i) => (
              <ServiceCard key={d.id} service={d} index={i} />
            ))}
          </div>
        </Shell>
      </section>

      <CtaBand />
    </>
  );
}
