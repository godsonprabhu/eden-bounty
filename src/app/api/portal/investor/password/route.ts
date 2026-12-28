import { NextResponse } from "next/server";
import { requirePortalUser } from "@/lib/portal-auth";
const strongPassword = (value: string) => value.length >= 12 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value) && /[^A-Za-z0-9]/.test(value);
export async function POST(request: Request) {
  const auth = await requirePortalUser("INVESTOR");
  if ("error" in auth) return auth.error;
  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ detail: "Invalid request body." }, { status: 400 });
  }
  const input = body as Record<string, unknown>;
  const currentPassword = typeof input.current_password === "string" ? input.current_password : "";
  const newPassword = typeof input.new_password === "string" ? input.new_password : "";
  if (!currentPassword || !strongPassword(newPassword)) return NextResponse.json({ detail: "The new password must be at least 12 characters and include upper/lowercase letters, a number and a symbol." }, { status: 400 });
  if (currentPassword === newPassword) return NextResponse.json({ detail: "Choose a password different from your current password." }, { status: 400 });
  const { error: verifyError } = await auth.supabase.auth.signInWithPassword({ email: auth.profile.email, password: currentPassword });
  if (verifyError) return NextResponse.json({ detail: "Current password is incorrect." }, { status: 400 });
  const { error: updateError } = await auth.supabase.auth.updateUser({ password: newPassword });
  if (updateError) return NextResponse.json({ detail: "Unable to update password." }, { status: 400 });
  await auth.supabase.auth.signOut();
  return NextResponse.json({ data: { success: true } });
}
