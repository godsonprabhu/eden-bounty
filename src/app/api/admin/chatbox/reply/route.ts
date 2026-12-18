import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/lib/admin-auth";
import { sendResendNotification } from "@/lib/public-intake";

const ReplySchema = z.object({
  enquiry_id: z.string().uuid(),
  message: z.string().trim().min(1).max(10000),
});

export async function POST(request: Request) {
  const auth = await requireAdminUser();
  if ("error" in auth) return auth.error;

  try {
    const parsed = ReplySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ detail: "Invalid reply payload." }, { status: 422 });
    }

    const { enquiry_id, message } = parsed.data;
    const { data: enquiry, error: eqErr } = await auth.supabase
      .from("enquiries")
      .select("id, reference_number, business_email, product_focus")
      .eq("id", enquiry_id)
      .maybeSingle();

    if (eqErr || !enquiry) {
      return NextResponse.json({ detail: "Enquiry not found." }, { status: 404 });
    }

    const { data: note, error: noteErr } = await auth.supabase
      .from("enquiry_notes")
      .insert({
        id: crypto.randomUUID(),
        enquiry_id,
        admin_user_id: auth.user.id,
        note_text: message,
        is_internal_only: false,
      })
      .select("id, created_at")
      .single();

    if (noteErr) {
      return NextResponse.json({ detail: "Unable to save reply." }, { status: 400 });
    }

    await sendResendNotification(
      enquiry.business_email,
      `Re: ${enquiry.product_focus} (${enquiry.reference_number})`,
      message
    );

    return NextResponse.json({ success: true, data: note }, { status: 201 });
  } catch {
    return NextResponse.json({ detail: "Unable to send reply." }, { status: 500 });
  }
}
