import { supabase } from "../../supabaseClient";
import { listActiveProducers } from "../services/profilesService";
import { PRODUCTION_AREAS } from "./constants";

// { code, label, role, leaderId }. Who leads an area receives its work unless another person is chosen (ADR 0010).
export async function loadProductionAreaOptions() {
  const { data, error } = await supabase
    .from("production_areas").select("code,label,producer_role,leader_id").eq("is_active", true);
  if (error) throw error;
  return data?.map(({ code, label, producer_role: role, leader_id: leaderId }) => ({ code, label, role, leaderId })) || PRODUCTION_AREAS;
}

export async function loadActiveProducers(roles) {
  if (!roles.length) return [];
  const { data, error } = await listActiveProducers(roles);
  if (error) throw error;
  return data || [];
}
