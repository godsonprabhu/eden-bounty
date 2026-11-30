/**
 * Public canonical origin of the website.
 * Set NEXT_PUBLIC_SITE_URL at build time when using a custom production domain.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://eden-bounty-client.vercel.app").replace(/\/+$/, "");
