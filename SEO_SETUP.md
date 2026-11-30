# Eden Bounty SEO and Google Search Console

## Implemented

- The canonical production origin defaults to `https://eden-bounty-client.vercel.app` and can be
  set at build time with `NEXT_PUBLIC_SITE_URL` when the public domain changes.
- The homepage uses the title **Eden Bounty | Trading & Commercial Solutions**. Public pages have
  page-specific descriptions, canonical URLs, Open Graph tags, and Twitter card metadata.
- `/sitemap.xml` lists the homepage, About, Contact, Services, RFQ, and active service-detail routes
  defined in `src/data/divisions.ts`. It excludes redirected, administrative, and private routes.
  Sitemap `lastmod` dates are omitted because the project has no reliable public-page edit dates.
- `/robots.txt` permits public crawling, blocks account, authentication, admin, investor-portal,
  and API paths, and points to the canonical sitemap. These crawler directives do not provide
  access control; the existing authentication and authorization remain responsible for privacy.
- Organization and WebSite JSON-LD use company information already present in the project. Public
  pages add WebPage data, and service details add a BreadcrumbList matching the visible breadcrumb.
  Product schema is not used because the site has no dedicated public product-detail routes.
- Admin, customer account, investor portal, login, registration, password, email-verification,
  OAuth callback, and not-found pages carry `noindex` directives.
- The existing `src/app/icon.svg` remains the site icon. The existing industrial hero image is used
  for social previews.

## Configure the production origin on Vercel

In the Vercel project, open **Settings → Environment Variables** and set:

| Variable | Value | Environments |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | `https://eden-bounty-client.vercel.app` | Production |

This value is public and is embedded in metadata, canonical URLs, structured data, robots, and the
sitemap. Redeploy after changing it. The app defaults to this same production origin when the
variable is absent.

## Verify ownership in Google Search Console

1. Open [Google Search Console](https://search.google.com/search-console/) and choose **Add
   property**.
2. Select **URL prefix** and enter `https://eden-bounty-client.vercel.app`. A URL-prefix property
   supports HTML-tag verification for this Vercel-hosted site.
3. Choose the **HTML tag** verification method. Copy only the token from the tag's `content` value,
   not the full `<meta>` element. Do not use a made-up token.
4. In Vercel, add `GOOGLE_SITE_VERIFICATION` with only that exact token for the Production
   environment. Do not include `content=`, surrounding quotes, or the `<meta>` tag. This is a public
   verification token, not an application secret. Redeploy the frontend.
5. Open the deployed homepage source or inspect its `<head>` and confirm it contains
   `<meta name="google-site-verification" content="...">` with the token you received.
6. Return to Search Console and select **Verify**.

If `GOOGLE_SITE_VERIFICATION` is unset, the app runs normally and emits no Google verification tag.
The metadata configuration also strips a copied `content="TOKEN"` wrapper or extracts the token
from Google's full verification tag. Unsupported values are omitted instead of being emitted as a
malformed verification tag.

## Submit the sitemap

After the production deployment is live, open the property in Search Console, select **Sitemaps**,
enter `sitemap.xml`, and submit it. The sitemap is:

`https://eden-bounty-client.vercel.app/sitemap.xml`

The robots file is:

`https://eden-bounty-client.vercel.app/robots.txt`

Both routes are generated with Next.js metadata route conventions. Check that each returns HTTP 200
after deployment. The sitemap uses the canonical production origin even when a preview deployment
is being inspected.

## Request indexing and check status

Use **URL inspection** in Search Console for the homepage and important public pages such as
`/about`, `/services`, and active `/services/{slug}` pages. Once the live URL test succeeds, choose
**Request indexing**. Google decides when and whether to crawl and index a URL; submission does not
guarantee a ranking or immediate inclusion.

Check **Pages / Indexing** and URL inspection for the indexed URL, crawl status, selected canonical,
and any exclusion reason. A `site:eden-bounty-client.vercel.app` Google search can be a quick signal,
but Search Console is the authoritative diagnostic.

## Troubleshooting

- Confirm the Vercel production deployment is current and `NEXT_PUBLIC_SITE_URL` has no trailing
  path or typo.
- Open `/robots.txt` and `/sitemap.xml` directly. The sitemap should contain only canonical
  production URLs; authentication, admin, account, API, and investor-portal routes should not appear.
- View a public page's source and check its title, description, canonical, Open Graph tags, and
  structured data. Confirm there is no `noindex` on public pages.
- Check that private pages carry `noindex` and are absent from the sitemap. Robots disallow rules
  may prevent crawlers from fetching those routes; do not rely on robots for confidentiality.
- In Search Console, compare the user-declared canonical with Google's selected canonical. Resolve
  differences by fixing duplicate links or the canonical origin, then request a recrawl.
- For structured-data issues, validate the page's JSON-LD with Google's Rich Results Test or Schema.org
  Validator. Organization and WebSite data do not guarantee a special search result.
- Ensure public pages return successful responses without requiring sign-in. Search engines cannot
  index pages that are unavailable, blocked by a deployment error, or inaccessible to crawlers.

## Updating metadata

Public route metadata is defined with `createPageMetadata()` in `src/lib/seo.ts`. Update each page's
title, factual description, and canonical path there; dynamic service pages generate metadata from
the active service record and use the public route slug. Keep titles and descriptions specific and
readable, not repetitive or keyword-stuffed. Update the sitemap route list only when public routes
change, and keep it aligned with `generateStaticParams()` and the active divisions list.
