import { NextResponse } from "next/server";
import { requirePortalUser } from "@/lib/portal-auth";

export async function GET() {
  const auth = await requirePortalUser("INVESTOR");
  if (auth.error) return auth.error;

  const { data, error } = await auth.supabase
    .from("investor_kit_documents")
    .select("id,investor_id,title,description,category,financial_year,document_url,document_filename,document_size,is_published,published_at,display_order,created_at,updated_at")
    .eq("investor_id", auth.user.id)
    .eq("is_published", true)
    .order("financial_year", { ascending: false });

  if (error) {
    return NextResponse.json({ detail: "Failed to load kit documents." }, { status: 500 });
  }

  return NextResponse.json({ documents: data ?? [] });
}
