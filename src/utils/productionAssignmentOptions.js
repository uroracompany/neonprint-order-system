import { supabase } from "../../supabaseClient";
import { listActiveProducers } from "../services/profilesService";
import { PRODUCTION_AREAS } from "./constants";

export async function loadProductionAreaOptions() {
  const { data, error } = await supabase
    .from("production_areas").select("code,label,producer_role").eq("is_active", true);
  if (error) throw error;
  return data?.map(({ code, label, producer_role: role }) => ({ code, label, role })) || PRODUCTION_AREAS;
}

export async function loadActiveProducers(roles) {
  if (!roles.length) return [];
  const { data, error } = await listActiveProducers(roles);
  if (error) throw error;
  return data || [];
}
