import crypto from "crypto";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getInvestorComments(supabase: any, investorId: string) {
  const { data, error } = await supabase
    .from("investor_comments")
    .select("id, subject, comment, status, admin_notes, created_at")
    .eq("investor_id", investorId)
    .order("created_at", { ascending: false });

  if (error) {
    return { data: null, error };
  }
  return { data: data ?? [], error: null };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function createInvestorComment(supabase: any, investorId: string, body: any) {
  const { data, error } = await supabase
    .from("investor_comments")
    .insert({
      id: crypto.randomUUID(),
      investor_id: investorId,
      subject: body.subject,
      comment: body.comment,
      status: "SUBMITTED",
    })
    .select("id, subject, comment, status, created_at")
    .single();

  return { data, error };
}
