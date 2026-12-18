import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("services")
      .select(
        "id, code, name, sector, accent_color, image, images, description, scope_focus, highlights, capabilities, product_offerings, packaging_options, specifications, target_customers, applications, documents, display_order"
      )
      .eq("is_active", true)
      .order("display_order", { ascending: true });

    if (error) {
      return NextResponse.json({ error: "Failed to load services." }, { status: 500 });
    }
    return NextResponse.json({ data: data ?? [] });
  } catch {
    return NextResponse.json({ error: "Unable to load services." }, { status: 500 });
  }
}
