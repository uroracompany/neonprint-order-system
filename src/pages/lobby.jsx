// Supabase client and React imports
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { supabase } from "../../supabaseClient"
import { isAuthSessionPersistenceEnabled, setAuthSessionPersistence, signOutAuth } from "../utils/authManager";
import { useAuth } from "../hooks/useAuth";
import { normalizeEmailForAuth } from "../utils/fileValidation";
import { AUTH_NOTICE, createAuthError, getAuthFeedbackMessage, getLoginErrorCode } from "../utils/authFeedback";
import { getAuthProfile } from "../utils/authProfile";
import { getAuthMfaState } from "../utils/authMfa";

// Styles & Assets
import "../css-components/lobby.css"
import Logo from "../assets/images/logo-neonprint.jpg"

const MFA_GENERIC_ERROR = "No se pudo validar el segundo factor.";

const ROLE_ROUTES = {
  admin: "/dashboard",
  seller: "/page-seller",
  semi_admin: "/page-seller",
  designer: "/designer",
  quote: "/quote",
  digital_producer: "/production",
  dtf_producer: "/production",
  ploteo_producer: "/production",
  delivery: "/delivery",
};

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


// ICONS (kept inline for simplicity, can be moved to separate files if needed)
const IcoMail = ({ color = "currentColor" }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="4" width="20" height="16" rx="2" />
    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
  </svg>
);
const IcoLock = ({ color = "currentColor" }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="11" width="18" height="11" rx="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);
const IcoAlert = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
    <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
  </svg>
);
const IcoOk = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" />
  </svg>
);

/* ── Logo true to the brand: tricolor rings cyan / magenta / yellow ── */
const NeonLogo = ({ size = 54 }) => (
  <div style={{
    width: size, height: size, borderRadius: "50%", flexShrink: 0,
    background: "conic-gradient(#00d4ff 0deg 118deg, #ff1f6e 118deg 238deg, #ffe600 238deg 360deg)",
    boxShadow: "0 0 0 2.5px rgba(255,255,255,.06), 0 8px 28px rgba(0,0,0,.55)",
    display: "flex", alignItems: "center", justifyContent: "center",
  }}>
    <img src={Logo} className="rounded-full" alt="Logo neonPrint" />
  </div>
);

/* ── Stat pill ── */
const StatPill = ({ label, value, color }) => (
  <div style={{
    display: "flex", flexDirection: "column", gap: 2,
    background: "rgba(255,255,255,.05)",
    border: "1px solid rgba(255,255,255,.09)",
    borderRadius: 10, padding: "10px 18px",
  }}>
    <span style={{ color, fontSize: 20, fontWeight: 700, lineHeight: 1, fontFamily: "'Poppins',sans-serif" }}>{value}</span>
    <span style={{ color: "rgba(255,255,255,.38)", fontSize: 10, fontWeight: 400, letterSpacing: ".6px", textTransform: "uppercase" }}>{label}</span>
  </div>
);

/* ─── Main ──────────────────────────────────────────────── */
export default function Lobby() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null);
  const [fieldErr, setFieldErr] = useState(false);
  const [focused, setFocused] = useState(null);
  const [pendingNavigation, setPendingNavigation] = useState(null);
  const captchaNodeRef = useRef(null);
  const captchaWidgetIdRef = useRef(null);
  const emailInputRef = useRef(null);
  const passwordInputRef = useRef(null);
  const unlockedFieldsRef = useRef({ email: false, password: false });
  const [unlockedFields, setUnlockedFields] = useState({ email: false, password: false });

  const clearMsg = () => { setMessage(null); setFieldErr(false); };
  const navigate = useNavigate();
  const location = useLocation();
  const { user: authUser, profile: authProfile, authError, initialLoading, loading: authLoading, mfaLevel, hasVerifiedMfaFactor } = useAuth();
  const suppressRestoredRedirect = useRef(Boolean(location.state?.loginNotice));

  useEffect(() => {
    if (!pendingNavigation) return;
    if (authError?.code === AUTH_NOTICE.PROFILE_UNAVAILABLE) {
      setPendingNavigation(null);
      setMessage({ type: "error", text: getAuthFeedbackMessage(AUTH_NOTICE.PROFILE_UNAVAILABLE) });
      void Promise.resolve(signOutAuth({ scope: "local", suppressRemoteError: true })).catch(() => undefined);
      return;
    }
    if (authUser?.id !== pendingNavigation.userId || authProfile?.role !== pendingNavigation.role) return;

    setPendingNavigation(null);
    navigate(ROLE_ROUTES[pendingNavigation.role] || "/", { replace: true });
  }, [authError?.code, authProfile?.role, authUser?.id, navigate, pendingNavigation]);

  const clearLoginFields = useCallback(() => {
    setEmail("");
    setPassword("");
    setMessage(null);
    setFieldErr(false);
    setFocused(null);
    unlockedFieldsRef.current = { email: false, password: false };
    setUnlockedFields({ email: false, password: false });
    if (emailInputRef.current) emailInputRef.current.value = "";
    if (passwordInputRef.current) passwordInputRef.current.value = "";
  }, []);

  const unlockLoginField = (field, inputRef, setValue) => {
    if (!unlockedFieldsRef.current[field]) {
      unlockedFieldsRef.current[field] = true;
      if (inputRef.current?.value) {
        inputRef.current.value = "";
        setValue("");
      }
      setUnlockedFields(previous => ({ ...previous, [field]: true }));
    }
  };

  useEffect(() => {
    if (location.pathname !== "/") return undefined;

    clearLoginFields();
    const scrubAutofill = () => {
      if (!unlockedFieldsRef.current.email && emailInputRef.current) {
        emailInputRef.current.value = "";
      }
      if (!unlockedFieldsRef.current.password && passwordInputRef.current) {
        passwordInputRef.current.value = "";
      }
    };
    const timer = window.setTimeout(scrubAutofill, 250);

    return () => window.clearTimeout(timer);
  }, [clearLoginFields, location.pathname]);

  useEffect(() => {
    const loginNotice = location.state?.loginNotice;
    if (!loginNotice) return;
    suppressRestoredRedirect.current = true;
    setMessage({ type: "error", text: getAuthFeedbackMessage(loginNotice) });
    navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, location.state?.loginNotice, navigate]);

  useEffect(() => {
    if (suppressRestoredRedirect.current || location.state?.loginNotice || loading || pendingNavigation || (initialLoading ?? authLoading)) return;
    if (!authUser?.id || !authProfile || authError || authProfile.employment_status === false || authProfile.deleted_at) return;
    const route = ROLE_ROUTES[authProfile.role];
    if (!route) return;
    if (authProfile.role === "admin" && (!mfaLevel || typeof hasVerifiedMfaFactor !== "boolean" || (hasVerifiedMfaFactor && mfaLevel !== "aal2"))) return;
    navigate(route, { replace: true });
  }, [authError, authLoading, authProfile, authUser?.id, hasVerifiedMfaFactor, initialLoading, loading, location.state?.loginNotice, mfaLevel, navigate, pendingNavigation]);

  const getCaptchaToken = async () => {
    if (!captchaConfig || !captchaNodeRef.current) return "";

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
        if (!captchaWidgetIdRef.current) {
          captchaWidgetIdRef.current = api.render(captchaNodeRef.current, options);
        } else if (api.reset) {
          api.reset(captchaWidgetIdRef.current);
        }

        const execution = api.execute?.(captchaWidgetIdRef.current, { async: true });
        if (execution?.then) {
          execution.then((token) => finish(token)).catch(() => finish());
        }
      } catch {
        finish();
      }
    });
  };

  const loadUserProfile = async (userId) => {
    try {
      const data = await getAuthProfile(userId);
      if (!data?.role) throw new Error("profile unavailable");
      return data;
    } catch {
      throw createAuthError(AUTH_NOTICE.PROFILE_UNAVAILABLE);
    }
  };

  const requireAdminMfa = async (profile, userId) => {
    if (profile.role !== "admin") return;

    const { currentLevel, factors } = await getAuthMfaState(userId);
    if (currentLevel === "aal2") return;

    const verifiedTotp = factors?.totp?.find((factor) => factor.status === "verified");
    if (!verifiedTotp?.id) {
      return;
    }

    const code = window.prompt("Codigo de verificacion 2FA")?.replace(/\s+/g, "");
    if (!code || code.length < 6) throw createAuthError(AUTH_NOTICE.MFA_REQUIRED);

    const { error } = await supabase.auth.mfa.challengeAndVerify({
      factorId: verifiedTotp.id,
      code,
    });
    if (error) throw createAuthError(AUTH_NOTICE.MFA_REQUIRED, MFA_GENERIC_ERROR);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("neonprint:mfa-verified", {
        detail: { userId },
      }));
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    const normalizedEmail = normalizeEmailForAuth(email);

    // Basic validation Email and Password not empty
    if (!normalizedEmail || !password) {
      setMessage({ type: "error", text: "Por favor, completa todos los campos." });
      setFieldErr(true);
      return;
    }
    setLoading(true);
    setMessage(null);
    setFieldErr(false);

    let loginSessionCreated = false;
    const previousSessionPersistence = isAuthSessionPersistenceEnabled();
    try {
      setAuthSessionPersistence(false);
      setEmail(normalizedEmail);
      const captchaToken = await getCaptchaToken();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
        options: captchaToken ? { captchaToken } : undefined,
      });
      if (error) {
        throw error;
      }
      loginSessionCreated = Boolean(data?.session?.access_token || data?.user?.id);

      const profiles = await loadUserProfile(data.user.id);
      if (profiles?.employment_status === false) {
        await signOutAuth({ scope: "local" });
        loginSessionCreated = false;
        setAuthSessionPersistence(previousSessionPersistence);
        setMessage({
          type: "error",
          text: getAuthFeedbackMessage(AUTH_NOTICE.ACCOUNT_INACTIVE),
        });
        setLoading(false);
        return;
      }

      await requireAdminMfa(profiles, data.user.id);
      setAuthSessionPersistence(true);

      setMessage({
        type: "success",
        text: "Acceso concedido. Redirigiendo...",
      });

      // AuthProvider is the session authority. Wait for it to publish the same
      // user/profile before entering a protected route, otherwise a fast
      // navigation can race ProtectedRoute and bounce back to the lobby.
      setPendingNavigation({ userId: data.user.id, role: profiles.role });
    } catch (error) {
      // A rejected password attempt must not sign out an already-open session.
      // Clean up only a session created by this successful login if a later
      // profile or MFA validation fails.
      if (loginSessionCreated) {
        try {
          await signOutAuth({ scope: "local" });
        } catch {
          // Keep the original, generic login/profile error for the employee.
        } finally {
          // Restore the prior mode even when local cleanup itself fails.
          setAuthSessionPersistence(previousSessionPersistence);
        }
      } else {
        // A rejected login must leave the previous session and its persistence
        // preference readable, even if the app was configured to remember it.
        setAuthSessionPersistence(previousSessionPersistence);
      }
      const errorCode = getLoginErrorCode(error);
      setMessage({
        type:"error",
        text: getAuthFeedbackMessage(errorCode),
      });

      setFieldErr(errorCode === AUTH_NOTICE.INVALID_CREDENTIALS);

    }finally {
      setLoading(false);
    }
  };


  return (
    <>
      <div className="login-root">

        {/* LEFT */}
        <div className="login-left">
          <div className="glow-tr" /><div className="glow-bl" />
          <div className="accent-line" /><div className="bg-text">NP</div>

          {/* Brand */}
          <div className="left-brand">
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <NeonLogo size={52} />
              <div>
                <div style={{ color: "#fff", fontSize: "clamp(15px,1.8vw,18px)", fontWeight: 700, lineHeight: 1.2 }}>
                  Neon<span style={{ color: "#00d4ff" }}>Print</span>
                </div>
                <div style={{ color: "rgba(255,255,255,.25)", fontSize: 10, fontWeight: 400, letterSpacing: "1.2px", textTransform: "uppercase", marginTop: 2 }}>
                  <span className="text-[#ff1f6e]"> Impresión Digital</span> · RD
                </div>
              </div>
            </div>
          </div>

          {/* Hero */}
          <div className="left-hero">
            <div className="eyebrow">Sistema de Gestión de Órdenes</div>
            <h1>
              Gestiona cada<br />
              <span className="c-cyan">orden</span> con<br />
              precisión <span className="c-pink">total</span>
            </h1>
            <div className="stats-row">
              <StatPill label="Órdenes hoy" value="—" color="#00d4ff" />
              <StatPill label="En producción" value="—" color="#ff1f6e" />
              <StatPill label="Completadas" value="—" color="#ffe600" />
            </div>
          </div>

          {/* Footer */}
          <div className="left-footer">
            <p style={{ color: "rgba(255,255,255,.15)", fontSize: 11, letterSpacing: ".3px", lineHeight: 1.7 }}>
              © {new Date().getFullYear()} NeonPrint &nbsp;·&nbsp; Portal exclusivo para empleados<br />
              (809) 707-9634
            </p>
          </div>
        </div>

        {/* RIGHT */}
        <div className="login-right">
          <div className="form-inner">

            <div className="portal-badge"><span className="dot" />Sistema Interno</div>

            <div className="form-header">
              <h2>Iniciar sesión</h2>
              <p>Ingresa tus credenciales para acceder a tu cuenta</p>
            </div>

            {message && (
              <div className={`msg-box ${message.type}`} role={message.type === "error" ? "alert" : "status"} aria-live="polite">
                {message.type === "error" ? <IcoAlert /> : <IcoOk />}
                <span>{message.text}</span>
              </div>
            )}

            <form onSubmit={handleLogin} noValidate autoComplete="off">
              <div className="field-wrap">
                <label className="field-label" htmlFor="np-email">Correo electrónico</label>
                <div className="field-rel">
                  <span className="field-ico" style={{ color: focused === "email" ? "#00aac4" : "#9ca3af" }}><IcoMail /></span>
                  <input id="np-email" type="email" placeholder="usuario@empresa.com"
                    name="np-login-identifier" autoComplete="off" readOnly={!unlockedFields.email}
                    ref={emailInputRef} value={email}
                    className={`field-input${fieldErr ? " err" : ""}`}
                    onFocus={() => { unlockLoginField("email", emailInputRef, setEmail); setFocused("email"); }}
                    onBlur={() => { setFocused(null); setEmail(prev => normalizeEmailForAuth(prev)); }}
                    onChange={e => { unlockLoginField("email", emailInputRef, setEmail); setEmail(e.target.value); clearMsg(); }} />
                </div>
              </div>

              <div className="field-wrap">
                <label className="field-label" htmlFor="np-pass">Contraseña</label>
                <div className="field-rel">
                  <span className="field-ico" style={{ color: focused === "pass" ? "#00aac4" : "#9ca3af" }}><IcoLock /></span>
                  <input id="np-pass" type="password" placeholder="••••••••••"
                    name="np-login-secret" autoComplete="new-password" readOnly={!unlockedFields.password}
                    ref={passwordInputRef} value={password}
                    className={`field-input${fieldErr ? " err" : ""}`}
                    onFocus={() => { unlockLoginField("password", passwordInputRef, setPassword); setFocused("pass"); }}
                    onBlur={() => setFocused(null)}
                    onChange={e => { unlockLoginField("password", passwordInputRef, setPassword); setPassword(e.target.value); clearMsg(); }} />
                </div>
              </div>

              <div ref={captchaNodeRef} aria-hidden="true" style={{ display: "none" }} />

              <button className="btn-login" type="submit" disabled={loading}>
                {loading ? (
                  <><span style={{ width: 15, height: 15, display: "inline-block", border: "2px solid rgba(255,255,255,.3)", borderTopColor: "#fff", borderRadius: "50%", animation: "spin .65s linear infinite" }} />Verificando...</>
                ) : (
                  <>Acceder al sistema
                    <span className="btn-arrow">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="5" y1="12" x2="19" y2="12" /><polyline points="12 5 19 12 12 19" />
                      </svg>
                    </span>
                  </>
                )}
              </button>
            </form>

            <div className="divider">acceso seguro</div>
          </div>
        </div>

      </div>
    </>
  );
}
