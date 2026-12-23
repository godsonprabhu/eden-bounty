import { requireAdminUser } from "@/lib/admin-auth";
import { setCsrfTokenCookie, clearCsrfTokenCookie, generateCsrfToken } from "@/lib/csrf";

export async function GET() {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  const token = generateCsrfToken();
  return setCsrfTokenCookie(token);
}

export async function DELETE() {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  return clearCsrfTokenCookie();
}
