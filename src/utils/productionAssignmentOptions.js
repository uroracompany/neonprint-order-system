import { supabase } from "../../supabaseClient";
import { listActiveProducers } from "../services/profilesService";
import { PRODUCTION_AREAS } from "./constants";
import { MAKER_ROLE } from "./designerFileSettings";

// { code, label, role, leaderId }. Who leads an area receives its work unless another person is chosen (ADR 0010).
export async function loadProductionAreaOptions() {
  const { data, error } = await supabase
    .from("production_areas").select("code,label,producer_role,leader_id").eq("is_active", true);
  if (error) throw error;
  return data?.map(({ code, label, producer_role: role, leader_id: leaderId }) => ({ code, label, role, leaderId })) || PRODUCTION_AREAS;
}

/** { areas, producers }: the areas and who can receive their work, each one with their role. */
export async function loadProductionTeam() {
  const areas = await loadProductionAreaOptions();
  const roles = [...new Set(areas.map((area) => area.role).filter(Boolean))];
  if (!roles.length) return { areas, producers: [] };
  const { data, error } = await listActiveProducers([...roles, MAKER_ROLE]);
  if (error) throw error;
  return { areas, producers: data || [] };
}
