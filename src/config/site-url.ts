/**
 * Public canonical origin of the website.
 * Set NEXT_PUBLIC_SITE_URL explicitly in Vercel for every production deployment.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.edenbounty.org").replace(/\\/+$/, "");
