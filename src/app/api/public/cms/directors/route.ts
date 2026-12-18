import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("directors")
      .select("id, full_name, designation, category, photo_url, bio, experience, linkedin_url, display_order")
      .eq("is_active", true)
      .order("display_order", { ascending: true });

    if (error) {
      return NextResponse.json({ error: "Failed to load directors." }, { status: 500 });
    }
    return NextResponse.json({ data: data ?? [] });
  } catch {
    return NextResponse.json({ error: "Unable to load directors." }, { status: 500 });
  }
}
