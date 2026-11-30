import { MetadataRoute } from "next";
import { businessDivisions } from "@/data/divisions";
import { canonicalUrl } from "@/lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  const publicRoutes = [
    { path: "/", priority: 1 },
    { path: "/about", priority: 0.7 },
    { path: "/contact", priority: 0.7 },
    { path: "/services", priority: 0.9 },
    { path: "/rfq", priority: 0.6 },
    ...businessDivisions.map(({ id }) => ({ path: `/services/${id}`, priority: 0.8 })),
  ];

  // No source-of-truth edit timestamps exist for these static pages, so avoid fabricated dates.
  return publicRoutes.map(({ path, priority }) => ({
    url: canonicalUrl(path),
    changeFrequency: "monthly",
    priority,
  }));
}
