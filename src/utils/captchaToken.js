const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || "";
const HCAPTCHA_SITE_KEY = import.meta.env.VITE_HCAPTCHA_SITE_KEY || "";

const getCaptchaConfig = () => {
  if (TURNSTILE_SITE_KEY) {
    return {
      provider: "turnstile",
      siteKey: TURNSTILE_SITE_KEY,
      scriptId: "np-turnstile-api",
      scriptSrc: "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit",
    };
  }

  if (HCAPTCHA_SITE_KEY) {
    return {
      provider: "hcaptcha",
      siteKey: HCAPTCHA_SITE_KEY,
      scriptId: "np-hcaptcha-api",
      scriptSrc: "https://js.hcaptcha.com/1/api.js?render=explicit",
    };
  }

  return null;
};

const captchaConfig = getCaptchaConfig();
const CAPTCHA_TIMEOUT_MS = Math.min(Math.max(Number(import.meta.env.VITE_CAPTCHA_TIMEOUT_MS) || 8000, 1000), 15000);

const loadExternalScript = (id, src, timeoutMs = CAPTCHA_TIMEOUT_MS) => new Promise((resolve, reject) => {
  if (typeof document === "undefined") {
    resolve();
    return;
  }

  let settled = false;
  let timer;
  const finish = (callback, value) => {
    if (settled) return;
    settled = true;
    if (timer) window.clearTimeout(timer);
    callback(value);
  };
  const fail = () => finish(reject, new Error("CAPTCHA_TIMEOUT"));
  const existing = document.getElementById(id);
  if (existing) {
    if (existing.dataset.loaded === "1") {
      resolve();
      return;
    }
    existing.addEventListener("load", () => finish(resolve), { once: true });
    existing.addEventListener("error", fail, { once: true });
    timer = window.setTimeout(fail, timeoutMs);
    return;
  }

  const script = document.createElement("script");
  script.id = id;
  script.src = src;
  script.async = true;
  script.defer = true;
  script.dataset.loaded = "0";
  script.addEventListener("load", () => {
    script.dataset.loaded = "1";
    finish(resolve);
  }, { once: true });
  script.addEventListener("error", fail, { once: true });
  timer = window.setTimeout(fail, timeoutMs);
  document.head.appendChild(script);
});

/**
 * Resolves with an invisible captcha token, or "" when no provider is configured
 * or it does not answer in time (the auth server decides whether to accept that).
 * `widgetIdRef` keeps the rendered widget between attempts, so `node` must stay mounted.
 */
export async function requestCaptchaToken(node, widgetIdRef) {
  if (!captchaConfig || !node) return "";

  try {
    await loadExternalScript(captchaConfig.scriptId, captchaConfig.scriptSrc);
  } catch {
    return "";
  }
  const api = window[captchaConfig.provider];
  if (!api?.render) return "";

  return new Promise((resolve) => {
    let settled = false;
    let timeoutId;
    const finish = (token = "") => {
      if (settled) return;
      settled = true;
      if (timeoutId) window.clearTimeout(timeoutId);
      resolve(token || "");
    };
    const options = {
      sitekey: captchaConfig.siteKey,
      size: "invisible",
      callback: (token) => finish(token),
      "error-callback": () => finish(),
      "expired-callback": () => finish(),
    };

    timeoutId = window.setTimeout(() => finish(), CAPTCHA_TIMEOUT_MS);
    try {
      if (!widgetIdRef.current) {
        widgetIdRef.current = api.render(node, options);
      } else if (api.reset) {
        api.reset(widgetIdRef.current);
      }

      const execution = api.execute?.(widgetIdRef.current, { async: true });
      if (execution?.then) {
        execution.then((token) => finish(token)).catch(() => finish());
      }
    } catch {
      finish();
    }
  });
}
