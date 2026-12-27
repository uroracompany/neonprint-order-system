import { getProfileById } from "../services/profilesService";

// Deduplicate only in-flight reads. Settled results are discarded so another
// login can never reuse profile data from a previous user.
const profilePromises = new Map();
const PROFILE_COLUMNS = "id, name, email, role, employment_status, deleted_at, created_at";
// A slow server gets no other question while it may still answer the first one.
export const PROFILE_REQUEST_TIMEOUT_MS = 20_000;
const ATTEMPTS = 3;
const RETRY_MS = 1_000;
// The server answered: there is no such profile. Asking again would not change it.
const NO_ROW = "PGRST116";

const createProfileTimeoutError = () => Object.assign(
  new Error("La validación del perfil tardó demasiado."),
  { code: "PROFILE_TIMEOUT", status: 408 },
);
const wait = (ms) => new Promise((resolve) => { globalThis.setTimeout(resolve, ms); });

async function readOnce(userId, timeoutMs) {
  let timeoutId;
  const timeoutRequest = new Promise((_, reject) => {
    timeoutId = globalThis.setTimeout(() => reject(createProfileTimeoutError()), timeoutMs);
  });
  try {
    const { data, error } = await Promise.race([getProfileById(userId, PROFILE_COLUMNS), timeoutRequest]);
    if (error) throw error;
    return data || null;
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

// The person has already signed in: a slow or cut connection is no reason to send them out at the first try.
async function readPatiently(userId, { timeoutMs = PROFILE_REQUEST_TIMEOUT_MS, retryMs = RETRY_MS }) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await readOnce(userId, timeoutMs);
    } catch (error) {
      if (attempt >= ATTEMPTS || error?.code === NO_ROW) throw error;
      await wait(retryMs * attempt);
    }
  }
}

export function getAuthProfile(userId, options = {}) {
  if (!userId) return Promise.resolve(null);
  const existing = profilePromises.get(userId);
  if (existing) return existing;

  const request = readPatiently(userId, options).finally(() => {
    if (profilePromises.get(userId) === request) profilePromises.delete(userId);
  });
  profilePromises.set(userId, request);
  return request;
}

export function __resetAuthProfileRequests() {
  profilePromises.clear();
}
