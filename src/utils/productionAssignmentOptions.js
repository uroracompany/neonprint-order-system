import { supabase } from "../../supabaseClient";
import { PRODUCTION_AREAS } from "./constants";

export async function loadProductionAreaOptions() {
  const { data, error } = await supabase
    .from("production_areas").select("code,label,producer_role").eq("is_active", true);
  if (error) throw error;
  return data?.map(({ code, label, producer_role: role }) => ({ code, label, role })) || PRODUCTION_AREAS;
}

export async function loadActiveProducers(roles) {
  if (!roles.length) return [];
  const { data, error } = await supabase.from("profiles")
    .select("id,name,email,role").in("role", roles)
    .or("employment_status.eq.true,employment_status.is.null").is("deleted_at", null).order("name");
  if (error) throw error;
  return data || [];
}
