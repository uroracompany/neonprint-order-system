import { createClient } from "@supabase/supabase-js";

export function jsonResponse(status, body) {
  return { status, body };
}

function getBearerToken(token = "") {
  return String(token).replace(/^Bearer\s+/i, "").trim();
}

// The token's claimed subject, read without verification. It is only used to start the profile read early; the
// profile is used only after auth.getUser() has verified the token and returned that same user id.
export const readUnverifiedTokenSubject = (accessToken) => {
  try {
    const payload = accessToken.split(".")[1];
    if (!payload) return null;
    const json = Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
    const sub = JSON.parse(json)?.sub;
    return typeof sub === "string" && sub ? sub : null;
  } catch {
    return null;
  }
};

function debugAuth(message, details = {}, env = process.env) {
  if (env.ADMIN_AUTH_DEBUG !== "1") return;
  const safeDetails = Object.fromEntries(
    Object.entries(details).filter(([key]) => !/token|secret|key|email/i.test(key))
  );
  console.warn(`[admin-auth] ${message}`, safeDetails);
}

function isAuthConnectivityError(error) {
  const message = String(error?.message || "");
  return /fetch failed|network|timeout|certificate|TLS|SSL/i.test(message);
}

export async function verifyAdmin(token, supabaseUrl, _anonKey, serviceRoleKey = "", env = process.env) {
  const accessToken = getBearerToken(token);

  if (!accessToken) {
    debugAuth("missing-token", {}, env);
    return { authorized: false, status: 401, code: "AUTH_REQUIRED", error: "Token de autenticacion requerido." };
  }

  if (!supabaseUrl || !serviceRoleKey) {
    debugAuth("missing-config", { hasUrl: Boolean(supabaseUrl), hasServiceRole: Boolean(serviceRoleKey) }, env);
    return { authorized: false, status: 500, code: "INTERNAL", error: "Configuracion de Supabase incompleta." };
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(accessToken);
  const user = authData?.user;

  if (authError && isAuthConnectivityError(authError)) {
    debugAuth("auth-connectivity-error", { authError: authError?.message }, env);
    return {
      authorized: false,
      status: 503,
      code: "NETWORK",
      error: "No se pudo validar la sesion con Supabase Auth. Revisa la conexion TLS/certificados del servidor local.",
    };
  }

  if (authError || !user?.id) {
    debugAuth("invalid-token", { authError: authError?.message }, env);
    return { authorized: false, status: 401, code: "SESSION_EXPIRED", error: "Tu sesion expiro o no es valida. Inicia sesion nuevamente." };
  }

  const { data: profile, error: profileError } = await supabaseAdmin
    .from("profiles")
    .select("id,name,email,role,employment_status,deleted_at,created_at")
    .eq("id", user.id)
    .single();

  if (profileError || !profile) {
    debugAuth("profile-not-found", { userId: user.id, profileError: profileError?.message }, env);
    return { authorized: false, status: 403, code: "PROFILE_UNAVAILABLE", error: "Tu perfil no esta disponible." };
  }

  if (profile.role !== "admin") {
    debugAuth("not-admin", { userId: user.id, role: profile.role }, env);
    return { authorized: false, status: 403, code: "FORBIDDEN", error: "Se requieren permisos de administrador." };
  }

  if (profile.employment_status === false || profile.deleted_at) {
    debugAuth("inactive-admin", { userId: user.id }, env);
    return { authorized: false, status: 403, code: "ACCOUNT_INACTIVE", error: "Tu usuario esta inactivo." };
  }

  debugAuth("authorized-admin", { userId: user.id }, env);
  return { authorized: true, user, profile };
}

export async function requireAdmin(authHeader = "", env = process.env) {
  return verifyAdmin(
    authHeader,
    env.SUPABASE_URL,
    env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY,
    env.SUPABASE_SERVICE_ROLE_KEY,
    env
  );
}

export async function requireAuthenticated(authHeader = "", env = process.env, options = {}) {
  const accessToken = getBearerToken(authHeader);
  const allowedRoles = Array.isArray(options.allowedRoles) ? options.allowedRoles : [];

  if (!accessToken) {
    debugAuth("missing-token", {}, env);
    return { authorized: false, status: 401, code: "AUTH_REQUIRED", error: "Token de autenticacion requerido." };
  }

  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    debugAuth("missing-config", { hasUrl: Boolean(env.SUPABASE_URL), hasServiceRole: Boolean(env.SUPABASE_SERVICE_ROLE_KEY) }, env);
    return { authorized: false, status: 500, code: "INTERNAL", error: "Configuracion de Supabase incompleta." };
  }

  let supabaseAdmin;
  try {
    supabaseAdmin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  } catch (clientError) {
    debugAuth("createClient-failed", { clientError: clientError?.message }, env);
    return { authorized: false, status: 500, code: "INTERNAL", error: "Error al conectar con Supabase. Verifica la configuracion." };
  }

  const readProfile = (userId) => supabaseAdmin
    .from("profiles")
    .select("id,name,email,role,employment_status,deleted_at,created_at")
    .eq("id", userId)
    .single();
  // The profile read starts together with the token check instead of after it: every call saves a trip to the database.
  const claimedUserId = readUnverifiedTokenSubject(accessToken);
  const [{ data: authData, error: authError }, claimedProfile] = await Promise.all([
    supabaseAdmin.auth.getUser(accessToken),
    claimedUserId ? readProfile(claimedUserId) : null,
  ]);
  const user = authData?.user;

  if (authError && isAuthConnectivityError(authError)) {
    debugAuth("auth-connectivity-error", { authError: authError?.message }, env);
    return {
      authorized: false,
      status: 503,
      code: "NETWORK",
      error: "No se pudo validar la sesion con Supabase Auth. Revisa la conexion TLS/certificados del servidor local.",
    };
  }

  if (authError || !user?.id) {
    debugAuth("invalid-token", { authError: authError?.message }, env);
    return { authorized: false, status: 401, code: "SESSION_EXPIRED", error: "Tu sesion expiro o no es valida. Inicia sesion nuevamente." };
  }

  const { data: profile, error: profileError } = claimedUserId === user.id
    ? claimedProfile
    : await readProfile(user.id);

  if (profileError || !profile) {
    debugAuth("profile-not-found", { userId: user.id, profileError: profileError?.message }, env);
    return { authorized: false, status: 403, code: "PROFILE_UNAVAILABLE", error: "Tu perfil no esta disponible." };
  }

  if (profile.employment_status === false || profile.deleted_at) {
    debugAuth("inactive-profile", { userId: user.id, role: profile.role }, env);
    return { authorized: false, status: 403, code: "ACCOUNT_INACTIVE", error: "Tu usuario esta inactivo." };
  }

  if (allowedRoles.length && !allowedRoles.includes(profile.role)) {
    debugAuth("role-not-allowed", { userId: user.id, role: profile.role }, env);
    return { authorized: false, status: 403, code: "FORBIDDEN", error: "No tienes permisos para esta accion." };
  }

  return { authorized: true, user, profile, supabaseAdmin, accessToken };
}
