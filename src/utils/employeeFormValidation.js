export const ADMIN_PASSWORD_MIN_LENGTH = 13;

export function getAdminPasswordPolicyError(password) {
  const value = String(password || "");

  if (value.length < ADMIN_PASSWORD_MIN_LENGTH) {
    return "La contraseña debe tener más de 12 caracteres.";
  }

  return null;
}
