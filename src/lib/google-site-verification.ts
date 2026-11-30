const GOOGLE_VERIFICATION_TOKEN_PATTERN = /^[A-Za-z0-9+/_=-]+$/;

function readAttribute(markup: string, name: string): string | undefined {
  const match = markup.match(
    new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"),
  );
  return match?.[1] ?? match?.[2] ?? match?.[3];
}

/**
 * Accepts Google's raw token and safely recovers common copy/paste wrappers. The value is
 * ultimately emitted by Next Metadata as the content of its own verification meta element.
 */
export function normalizeGoogleSiteVerification(raw: string | undefined): string | undefined {
  let value = raw?.trim();
  if (!value) return undefined;

  // Vercel values are sometimes entered with shell-style outer quotes around the whole value.
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))
  ) {
    value = value.slice(1, -1).trim();
  }

  if (/^<meta\b/i.test(value)) {
    const name = readAttribute(value, "name");
    if (name !== "google-site-verification") return undefined;
    value = readAttribute(value, "content");
  } else if (/^content\s*=/i.test(value)) {
    value = readAttribute(value, "content");
  }

  const token = value?.trim();
  if (!token || !GOOGLE_VERIFICATION_TOKEN_PATTERN.test(token)) return undefined;
  return token;
}
