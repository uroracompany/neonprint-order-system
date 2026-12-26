// Data of the finishes of a file (public.production_terminations). Each function answers the original { data, error } of Supabase.
import { supabase } from "../../supabaseClient";
import { getNow } from "../utils/serverTime";

const TABLE = "production_terminations";

export const listTerminations = () => supabase.from(TABLE).select("id,name,production_area_code").order("name");
export const createTermination = ({ name, production_area_code }) => supabase.from(TABLE).insert({ name, production_area_code });
export const updateTermination = (id, { name, production_area_code }) => supabase.from(TABLE).update({ name, production_area_code, updated_at: getNow().toISOString() }).eq("id", id);
export const deleteTermination = (id) => supabase.from(TABLE).delete().eq("id", id);
