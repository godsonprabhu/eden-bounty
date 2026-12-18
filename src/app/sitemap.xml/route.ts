import { businessDivisions } from "@/data/divisions";
import { canonicalUrl } from "@/lib/seo";

const SITEMAP_NAMESPACE = "http://www.sitemaps.org/schemas/sitemap/0.9";

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function GET(): Response {
  const publicRoutes = [
    "/",
    "/about",
    "/contact",
    "/services",
    "/rfq",
    "/privacy-policy",
    "/terms",
    "/cookie-policy",
    "/investor-terms",
    ...businessDivisions.map(({ id }) => `/services/${id}`),
  ];

  const entries = publicRoutes.map((path) => {
    const loc = new URL(canonicalUrl(path));
    if (loc.protocol !== "https:" || loc.hostname !== new URL(canonicalUrl("/")).hostname) {
      throw new Error("Sitemap URLs must use the configured HTTPS canonical origin.");
    }
    return `  <url>\n    <loc>${escapeXml(loc.toString())}</loc>\n  </url>`;
  });

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<urlset xmlns="${SITEMAP_NAMESPACE}">`,
    ...entries,
    "</urlset>",
    "",
  ].join("\n");

  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=3600",
    },
  });
}
