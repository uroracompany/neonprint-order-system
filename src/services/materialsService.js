// Capa de datos del catalogo de materiales (public.materials).
//
// Envoltura fina: cada funcion devuelve el mismo builder de Supabase que antes se
// creaba dentro de las pantallas, por lo que `await` entrega el `{ data, error }`
// original sin traducir errores. Los mensajes para el usuario (p. ej. 23505
// "ya existe") siguen en cada pantalla porque son decision de interfaz.
import { supabase } from "../../supabaseClient";
import { getNow } from "../utils/serverTime";

const TABLE = "materials";

/** Solo los nombres, ordenados. */
export const listMaterialNames = () => supabase.from(TABLE).select("name").order("name");

/** Catalogo para formularios: materiales con area de produccion asignada. */
export const listMaterialCatalog = () =>
  supabase
    .from(TABLE)
    .select("name,production_area_code")
    .not("production_area_code", "is", null)
    .order("name");

/** Listado completo para administracion. */
export const listMaterialsForAdmin = () =>
  supabase
    .from(TABLE)
    .select("id,name,production_area_code,created_at,updated_at")
    .order("name", { ascending: true });

export const createMaterial = ({ name, production_area_code }) =>
  supabase.from(TABLE).insert({ name, production_area_code });

export const updateMaterial = (id, { name, production_area_code }) =>
  supabase
    .from(TABLE)
    .update({ name, production_area_code, updated_at: getNow().toISOString() })
    .eq("id", id);

export const deleteMaterial = (id) => supabase.from(TABLE).delete().eq("id", id);

/** Areas de produccion que pueden tener materiales. */
export const listMaterialAreas = () => supabase.from("production_areas").select("code,label").eq("is_active", true).order("label");
