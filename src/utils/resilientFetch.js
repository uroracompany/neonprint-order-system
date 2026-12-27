// Fetch wrapper for the Supabase client (ADR-0006).
//
// - A network failure on the Data API or Storage becomes a readable Spanish error instead of
//   "TypeError: Failed to fetch", and marks the connection as lost (ConnectionStatusBanner).
// - A Data API request rejected because the access token expired (e.g. the tablet slept past the
//   token lifetime) refreshes the session once and retries; if the session cannot be refreshed the
//   user is signed out with the "Tu sesión expiró" notice instead of seeing "JWT expired".
// - A new session is counted from the moment it arrives, for as long as the server says it lasts. With the date of the
//   server, a computer whose clock is ahead takes every session for expired and asks for another without end.

export const NETWORK_UNAVAILABLE_CODE = "NETWORK_UNAVAILABLE";
export const NETWORK_UNAVAILABLE_MESSAGE =
  "No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.";
export const SESSION_EXPIRED_CODE = "SESSION_EXPIRED";
export const SESSION_EXPIRED_MESSAGE = "Tu sesión expiró. Inicia sesión nuevamente.";

const DATA_API_PATH = "/rest/v1/";
const STORAGE_API_PATH = "/storage/v1/";
const AUTH_TOKEN_PATH = "/auth/v1/token";
const EXPIRED_JWT_CODES = new Set(["PGRST301", "PGRST303"]);

// --- Connection status (read by ConnectionStatusBanner through useSyncExternalStore) ---

let serverReachable = true;
const listeners = new Set();

const setServerReachable = (reachable) => {
  if (serverReachable === reachable) return;
  serverReachable = reachable;
  listeners.forEach((listener) => listener());
};

export const getServerReachable = () => serverReachable;

export const subscribeToServerReachability = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const __resetServerReachabilityForTests = () => {
  serverReachable = true;
  listeners.clear();
};

// --- Helpers ---

const getRequestUrl = (input) => {
  if (typeof input === "string") return input;
  if (input && typeof input.url === "string") return input.url;
  return String(input ?? "");
};

const jsonErrorResponse = (status, code, message) => new Response(
  JSON.stringify({ code, message, details: null, hint: null, error: code, statusCode: String(status) }),
  { status, headers: { "Content-Type": "application/json" } },
);

const networkUnavailableResponse = () =>
  jsonErrorResponse(503, NETWORK_UNAVAILABLE_CODE, NETWORK_UNAVAILABLE_MESSAGE);

const sessionExpiredResponse = () => jsonErrorResponse(401, SESSION_EXPIRED_CODE, SESSION_EXPIRED_MESSAGE);

const isAbortError = (error) => error?.name === "AbortError" || error?.code === "ABORT_ERR";

const isNetworkError = (error) => {
  if (!error) return false;
  if (error.name === "AuthRetryableFetchError" || error.name === "TypeError") return true;
  return /failed to fetch|fetch failed|networkerror|load failed|network request failed/i.test(String(error.message || ""));
};

const isExpiredJwtResponse = async (response) => {
  if (response?.status !== 401) return false;
  try {
    const body = await response.clone().json();
    return EXPIRED_JWT_CODES.has(body?.code) || /jwt expired/i.test(String(body?.message || ""));
  } catch {
    return false;
  }
};

const readBearerToken = (headers) => {
  try {
    const value = new Headers(headers || {}).get("Authorization") || "";
    return value.startsWith("Bearer ") ? value.slice(7) : null;
  } catch {
    return null;
  }
};

// Without `expires_at`, Supabase works it out from `expires_in` and the clock it will compare it with.
const dateSessionHere = async (response) => {
  if (!response.ok) return response;
  const session = await response.clone().json().catch(() => null);
  if (!session?.expires_at || !session.expires_in) return response;
  const { expires_at: _serverDate, ...rest } = session;
  return new Response(JSON.stringify(rest), { status: response.status, statusText: response.statusText, headers: response.headers });
};

/**
 * @param {object} options
 * @param {typeof fetch} options.baseFetch underlying fetch
 * @param {(rejectedAccessToken: string|null) => Promise<string|null>} options.refreshAccessToken
 *   returns a new access token, or throws; must not go through this wrapper's Data API path
 * @param {() => unknown} options.onSessionExpired called once the session cannot be refreshed
 */
export function createResilientFetch({ baseFetch, refreshAccessToken, onSessionExpired }) {
  const send = async (input, init) => {
    try {
      const response = await baseFetch(input, init);
      setServerReachable(true);
      return response;
    } catch (error) {
      if (isAbortError(error)) throw error;
      setServerReachable(false);
      return networkUnavailableResponse();
    }
  };

  return async (input, init = {}) => {
    const url = getRequestUrl(input);
    if (url.includes(AUTH_TOKEN_PATH)) return dateSessionHere(await baseFetch(input, init));
    const isDataApi = url.includes(DATA_API_PATH);
    if (!isDataApi && !url.includes(STORAGE_API_PATH)) return baseFetch(input, init);

    const response = await send(input, init);
    if (!isDataApi || !(await isExpiredJwtResponse(response))) return response;

    let accessToken = null;
    try {
      accessToken = await refreshAccessToken(readBearerToken(init.headers));
    } catch (error) {
      if (isNetworkError(error)) {
        setServerReachable(false);
        return networkUnavailableResponse();
      }
      accessToken = null;
    }

    if (!accessToken) {
      try {
        await onSessionExpired?.();
      } catch {
        // The sign-out notice is best effort; the request still reports the expired session.
      }
      return sessionExpiredResponse();
    }

    const headers = new Headers(init.headers || {});
    headers.set("Authorization", `Bearer ${accessToken}`);
    return send(input, { ...init, headers });
  };
}
