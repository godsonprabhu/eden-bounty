import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authErr,
  } = await supabase.auth.getUser();

  if (authErr || !user) {
    return NextResponse.json({ detail: "Authentication required." }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("investor_kit_documents")
    .select("*")
    .eq("investor_id", user.id)
    .eq("is_published", true);

  if (error) {
    return NextResponse.json({ detail: error.message }, { status: 500 });
  }

  return NextResponse.json({ data });
}
