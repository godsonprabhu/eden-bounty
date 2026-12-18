import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("public_company_settings")
      .select(
        "legal_name, registration_number, description, about, mission, vision, core_values, office_address, corporate_email, telephone, website, incorporation_details, media"
      )
      .limit(1)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: "Failed to load company settings." }, { status: 500 });
    }
    return NextResponse.json({ data: data ?? null });
  } catch {
    return NextResponse.json({ error: "Unable to load company settings." }, { status: 500 });
  }
}
