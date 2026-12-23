// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getCustomerEnquiries(supabase: any, profileId: string) {
  const { data, error } = await supabase
    .from("enquiries")
    .select("id, reference_number, current_division_id, product_focus, quantity, unit_of_measurement, status, created_at, updated_at")
    .eq("customer_id", profileId)
    .order("created_at", { ascending: false });

  if (error) {
    return { data: null, error };
  }
  return { data: data ?? [], error: null };
}
