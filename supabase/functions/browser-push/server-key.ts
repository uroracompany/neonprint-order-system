// The key that a function works with: the new secret key of the project, which can be changed on its own, or the old
// service_role one while the project does not have it.
export const getServerKey = (read: (name: string) => string | undefined): string | undefined => {
  try {
    const key = JSON.parse(read("SUPABASE_SECRET_KEYS") || "{}")?.default;
    if (typeof key === "string" && key) return key;
  } catch {
    // Not readable: the old one.
  }
  return read("SUPABASE_SERVICE_ROLE_KEY");
};
