import { getProfileById } from "../services/profilesService";

// Deduplicate only in-flight reads. Settled results are discarded so another
// login can never reuse profile data from a previous user.
const profilePromises = new Map();
const PROFILE_COLUMNS = "id, name, email, role, employment_status, deleted_at, created_at";
export const PROFILE_REQUEST_TIMEOUT_MS = 10_000;
const ATTEMPTS = 3;
const RETRY_MS = 1_000;

const createProfileTimeoutError = () => Object.assign(
  new Error("La validación del perfil tardó demasiado."),
  { code: "PROFILE_TIMEOUT", status: 408 },
);

export function getAuthProfile(userId, { timeoutMs = PROFILE_REQUEST_TIMEOUT_MS } = {}) {
  if (!userId) return Promise.resolve(null);
  const existing = profilePromises.get(userId);
  if (existing) return existing;

  let timeoutId;
  const profileRequest = getProfileById(userId, PROFILE_COLUMNS)
    .then(({ data, error }) => {
      if (error) throw error;
      return data || null;
    });
  const timeoutRequest = new Promise((_, reject) => {
    timeoutId = globalThis.setTimeout(
      () => reject(createProfileTimeoutError()),
      Math.max(1, Number(timeoutMs) || PROFILE_REQUEST_TIMEOUT_MS),
    );
  });
  const request = Promise.race([profileRequest, timeoutRequest])
    .finally(() => {
      if (timeoutId) globalThis.clearTimeout(timeoutId);
      if (profilePromises.get(userId) === request) profilePromises.delete(userId);
    });

  profilePromises.set(userId, request);
  return request;
}

// The person has already signed in: a slow or cut connection is no reason to send them out at the first try.
export async function getAuthProfilePatiently(userId, { retryMs = RETRY_MS, ...options } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await getAuthProfile(userId, options);
    } catch (error) {
      if (attempt >= ATTEMPTS) throw error;
      await new Promise((resolve) => { globalThis.setTimeout(resolve, retryMs * attempt); });
    }
  }
}

export function __resetAuthProfileRequests() {
  profilePromises.clear();
}
