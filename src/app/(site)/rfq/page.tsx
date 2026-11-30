import { PageHero } from "@/components/site/PageHero";
import { Shell } from "@/components/site/primitives";
import { ContactDesk } from "@/components/contact/ContactDesk";
import { businessDivisions } from "@/data/divisions";
import { createPageMetadata, webPageStructuredData } from "@/lib/seo";
import { StructuredData } from "@/components/seo/StructuredData";

const rfqSeo = {
  title: "Request a Commercial Quotation",
  description:
    "Send a trade enquiry or request a wholesale quotation from Eden Bounty Sdn. Bhd. Choose a business service and provide your commercial requirements.",
  path: "/rfq",
};

export const metadata = createPageMetadata(rfqSeo);

export default async function RfqPage({
  searchParams,
}: {
  searchParams: Promise<{ division?: string | string[] }>;
}) {
  const { division } = await searchParams;
  const requested = Array.isArray(division) ? division[0] : division;
  const initialDivisionId = businessDivisions.some((d) => d.id === requested) ? requested : undefined;

  return (
    <>
      <StructuredData data={webPageStructuredData(rfqSeo)} />
      <PageHero
        eyebrow="Contact · Enquiry desk"
        title="Commercial enquiries & RFQ."
        intro="Select a commercial business division and submit an RFQ online, or prepare an email draft to review and send yourself."
      />
      <section id="inquiry" className="eb-section scroll-mt-24" aria-labelledby="rfq-heading">
        <Shell>
          <h2 id="rfq-heading" className="sr-only">Request for quotation form</h2>
          <ContactDesk initialDivisionId={initialDivisionId} />
        </Shell>
      </section>
    </>
  );
}
