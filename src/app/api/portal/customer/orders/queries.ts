// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getCustomerOrders(supabase: any, profileId: string) {
  const { data, error } = await supabase
    .from("orders")
    .select("id, reference_number, division_id, product_description, quantity, unit_of_measurement, total_amount, currency, status, created_at, updated_at")
    .eq("customer_id", profileId)
    .order("created_at", { ascending: false });

  if (error) {
    return { data: null, error };
  }
  return { data: data ?? [], error: null };
}
