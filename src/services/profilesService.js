// Data layer for public.profiles, browser side (anon key + RLS).
//
// Thin wrappers: each function returns the same Supabase builder the pages
// used inline, so `await` yields the original { data, error } and callers can
// keep chaining (.then, .or, ...). User-facing error messages stay in the
// screens. Server handlers (server/*.js) use the service-role client and must
// not import this module.
import { supabase } from "../../supabaseClient";

const TABLE = "profiles";
const STAFF_COLUMNS = "id, name, email, role, employment_status, deleted_at";

// One display name by id. `.single()` errors when the row is missing.
export const getProfileName = (id) => supabase.from(TABLE).select("name").eq("id", id).single();

// id + name for several ids.
export const listProfileNames = (ids) => supabase.from(TABLE).select("id, name").in("id", ids);

// id + name + email for several ids (used to label actors with an email fallback).
export const listProfileContacts = (ids) => supabase.from(TABLE).select("id, name, email").in("id", ids);

// Full profile row of one user, with caller-chosen columns.
export const getProfileById = (id, columns) => supabase.from(TABLE).select(columns).eq("id", id).single();

export const getNotificationSoundPreference = (id) => supabase
  .from(TABLE)
  .select("notification_sound_enabled")
  .eq("id", id)
  .maybeSingle();

// Active, non-deleted staff of any role.
export const listActiveStaff = () => supabase
  .from(TABLE)
  .select(STAFF_COLUMNS)
  .eq("employment_status", true)
  .is("deleted_at", null);

// Active, non-deleted staff limited to the given roles.
export const listActiveProfilesByRoles = (roles) => supabase
  .from(TABLE)
  .select("id,name,email,role,employment_status,deleted_at")
  .in("role", roles)
  .eq("employment_status", true)
  .is("deleted_at", null);

// Base query by role; the caller adds its own status filters.
export const listProfilesByRole = (role) => supabase.from(TABLE).select("id, name, role").eq("role", role);

// Designers able to take an order: active (or status not set) and not deleted, by name.
export const listActiveDesigners = () => supabase
  .from(TABLE)
  .select("id, name, role")
  .eq("role", "designer")
  .or("employment_status.eq.true,employment_status.is.null")
  .is("deleted_at", null)
  .order("name");

export const listActiveSemiAdmins = () => supabase
  .from(TABLE)
  .select("id, name, role")
  .eq("role", "semi_admin")
  .eq("employment_status", true)
  .is("deleted_at", null);

// Producers able to take work: active (or status not set) and not deleted, by name.
export const listActiveProducers = (roles) => supabase
  .from(TABLE)
  .select("id,name,email,role")
  .in("role", roles)
  .or("employment_status.eq.true,employment_status.is.null")
  .is("deleted_at", null)
  .order("name");
