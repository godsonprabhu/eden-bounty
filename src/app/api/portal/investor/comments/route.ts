import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePortalUser } from "@/lib/portal-auth";
import { getInvestorComments, createInvestorComment } from "./queries";

const CommentSchema = z.object({
  subject: z.string().trim().min(2).max(200),
  comment: z.string().trim().min(2).max(5000),
});

export async function GET() {
  const auth = await requirePortalUser("INVESTOR");
  if ("error" in auth) return auth.error;

  const { data, error } = await getInvestorComments(auth.supabase, auth.profile.id);

  if (error) {
    return NextResponse.json({ detail: "Failed to load comments." }, { status: 500 });
  }
  return NextResponse.json({ data: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await requirePortalUser("INVESTOR");
  if ("error" in auth) return auth.error;

  try {
    const parsed = CommentSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ detail: "Invalid comment payload." }, { status: 422 });
    }

    const { data, error } = await createInvestorComment(auth.supabase, auth.profile.id, parsed.data);

    if (error) {
      return NextResponse.json({ detail: "Unable to submit comment." }, { status: 400 });
    }
    return NextResponse.json({ data }, { status: 201 });
  } catch {
    return NextResponse.json({ detail: "Unable to process comment." }, { status: 500 });
  }
}
