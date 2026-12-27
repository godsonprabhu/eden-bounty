import type { Metadata } from "next";
import { SITE_URL } from "@/config/site-url";

const DEFAULT_SOCIAL_IMAGE = "/images/hero/hero-industrial.jpg";

export function canonicalUrl(path: string): string {
  return path === "/" ? SITE_URL : new URL(path, SITE_URL).toString();
}

export interface PageSeoInput {
  title: string;
  description: string;
  path: string;
  image?: string;
  absoluteTitle?: boolean;
}

export function createPageMetadata({
  title,
  description,
  path,
  image = DEFAULT_SOCIAL_IMAGE,
  absoluteTitle = false,
}: PageSeoInput): Metadata {
  const socialTitle = absoluteTitle ? title : `${title} | Eden Bounty`;
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: { canonical: canonicalUrl(path) },
    // Public page metadata owns its indexing directive. Keeping this out of the root
    // layout lets private route layouts emit a single noindex directive without duplicates.
    robots: { index: true, follow: true, googleBot: { index: true, follow: true } },
    openGraph: {
      type: "website",
      locale: "en_MY",
      url: canonicalUrl(path),
      siteName: "Eden Bounty",
      title: socialTitle,
      description,
      images: [{ url: image, alt: `${title} — Eden Bounty` }],
    },
    twitter: {
      card: "summary_large_image",
      title: socialTitle,
      description,
      images: [image],
    },
  };
}

export function webPageStructuredData({ title, description, path }: Pick<PageSeoInput, "title" | "description" | "path">) {
  const url = canonicalUrl(path);
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": `${url}#webpage`,
    url,
    name: title,
    description,
    isPartOf: { "@id": `${SITE_URL}/#website` },
    about: { "@id": `${SITE_URL}/#organization` },
    inLanguage: "en-MY",
  };
}
