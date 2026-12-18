import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.from("divisions").select("id").limit(1);
    if (error) {
      return NextResponse.json(
        { status: "degraded", database: "error", timestamp: new Date().toISOString() },
        { status: 503 }
      );
    }
    return NextResponse.json({
      status: "healthy",
      app: "EDEN BOUNTY Sdn. Bhd. API",
      database: "connected",
      timestamp: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      { status: "error", database: "unavailable", timestamp: new Date().toISOString() },
      { status: 503 }
    );
  }
}
