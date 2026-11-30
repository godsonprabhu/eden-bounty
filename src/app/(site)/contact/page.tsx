import { ContactHeroScene } from "@/components/contact/ContactHeroScene";
import { createPageMetadata, webPageStructuredData } from "@/lib/seo";
import { StructuredData } from "@/components/seo/StructuredData";

const contactSeo = {
  title: "Contact Eden Bounty",
  description:
    "Contact Eden Bounty Sdn. Bhd. in Shah Alam, Selangor, Malaysia, or send a commercial enquiry to the business team.",
  path: "/contact",
};

export const metadata = createPageMetadata(contactSeo);

export default function ContactPage() {
  return (
    <>
      <StructuredData data={webPageStructuredData(contactSeo)} />
      <ContactHeroScene />
    </>
  );
}
