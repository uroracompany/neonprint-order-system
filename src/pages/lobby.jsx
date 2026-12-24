import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { supabase } from "../../supabaseClient";
import { isAuthSessionPersistenceEnabled, setAuthSessionPersistence, signOutAuth } from "../utils/authManager";
import { useAuth } from "../hooks/useAuth";
import { normalizeEmailForAuth } from "../utils/fileValidation";
import { AUTH_NOTICE, createAuthError, getAuthFeedbackMessage, getLoginErrorCode } from "../utils/authFeedback";
import { getAuthProfile } from "../utils/authProfile";
import { getAuthMfaState } from "../utils/authMfa";
import { requestCaptchaToken } from "../utils/captchaToken";
import LoginShell from "../components/login/LoginShell";
import LoginCodeForm from "../components/login/LoginCodeForm";
import { LoginError, LoginField, LoginSubmit, LoginSuccess } from "../components/login/LoginParts";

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

const SUCCESS_NOTICE_MS = 900; // Long enough to read "Acceso concedido" before the work area opens.

const INVALID_CODE_MESSAGE = "Ese código no es válido. Escribe el que ves ahora en tu aplicación.";

const loadUserProfile = async (userId) => {
  try {
    const data = await getAuthProfile(userId);
    if (!data?.role) throw new Error("profile unavailable");
    return data;
  } catch {
    throw createAuthError(AUTH_NOTICE.PROFILE_UNAVAILABLE);
  }
};

// The verified authenticator an administrator still has to confirm, or null when none applies.
const getPendingMfaFactorId = async (profile, userId) => {
  if (profile.role !== "admin") return null;
  const { currentLevel, factors } = await getAuthMfaState(userId);
  if (currentLevel === "aal2") return null;
  return factors?.totp?.find((factor) => factor.status === "verified")?.id ?? null;
};

// Drops a session created by this form that never became a full access.
const discardCandidateSession = async (previousPersistence) => {
  try {
    await signOutAuth({ scope: "local" });
  } catch {
    // Keep the original, generic login/profile error for the employee.
  } finally {
    // Restore the prior mode even when local cleanup itself fails.
    setAuthSessionPersistence(previousPersistence);
  }
};

export default function Lobby() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [fieldErr, setFieldErr] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  // Password accepted, authenticator code still missing: { factorId, userId, role, previousPersistence }.
  const [mfaStep, setMfaStep] = useState(null);
  const [pendingNavigation, setPendingNavigation] = useState(null);
  const captchaNodeRef = useRef(null);
  const captchaWidgetIdRef = useRef(null);
  const emailInputRef = useRef(null);
  const passwordInputRef = useRef(null);
  const unlockedFieldsRef = useRef({ email: false, password: false });
  const [unlockedFields, setUnlockedFields] = useState({ email: false, password: false });

  const clearError = () => { setError(""); setFieldErr(false); };
  const navigate = useNavigate();
  const location = useLocation();
  const { user: authUser, profile: authProfile, authError, initialLoading, loading: authLoading, mfaLevel, hasVerifiedMfaFactor } = useAuth();
  const suppressRestoredRedirect = useRef(Boolean(location.state?.loginNotice));

  useEffect(() => {
    if (!pendingNavigation) return undefined;
    if (authError?.code === AUTH_NOTICE.PROFILE_UNAVAILABLE) {
      setPendingNavigation(null);
      setError(getAuthFeedbackMessage(AUTH_NOTICE.PROFILE_UNAVAILABLE));
      void Promise.resolve(signOutAuth({ scope: "local", suppressRemoteError: true })).catch(() => undefined);
      return undefined;
    }
    if (authUser?.id !== pendingNavigation.userId || authProfile?.role !== pendingNavigation.role) return undefined;

    // pendingNavigation stays set: the notice, not the form, is what shows while the work area downloads.
    const timer = window.setTimeout(() => navigate(ROLE_ROUTES[pendingNavigation.role] || "/", { replace: true }), SUCCESS_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [authError?.code, authProfile?.role, authUser?.id, navigate, pendingNavigation]);

  const clearLoginFields = useCallback(() => {
    setEmail("");
    setPassword("");
    setError("");
    setFieldErr(false);
    setShowPassword(false);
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
    setError(getAuthFeedbackMessage(loginNotice));
    navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, location.state?.loginNotice, navigate]);

  useEffect(() => {
    if (suppressRestoredRedirect.current || location.state?.loginNotice || loading || mfaStep || pendingNavigation || (initialLoading ?? authLoading)) return;
    if (!authUser?.id || !authProfile || authError || authProfile.employment_status === false || authProfile.deleted_at) return;
    const route = ROLE_ROUTES[authProfile.role];
    if (!route) return;
    if (authProfile.role === "admin" && (!mfaLevel || typeof hasVerifiedMfaFactor !== "boolean" || (hasVerifiedMfaFactor && mfaLevel !== "aal2"))) return;
    navigate(route, { replace: true });
  }, [authError, authLoading, authProfile, authUser?.id, hasVerifiedMfaFactor, initialLoading, loading, location.state?.loginNotice, mfaLevel, mfaStep, navigate, pendingNavigation]);

  // AuthProvider is the session authority. Wait for it to publish the same
  // user/profile before entering a protected route, otherwise a fast
  // navigation can race ProtectedRoute and bounce back to the lobby.
  const grantAccess = ({ userId, role }) => {
    setAuthSessionPersistence(true);
    setPassword("");
    setMfaStep(null);
    setPendingNavigation({ userId, role });
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    const normalizedEmail = normalizeEmailForAuth(email);

    if (!normalizedEmail || !password) {
      setError("Escribe tu correo y tu contraseña.");
      setFieldErr(true);
      return;
    }
    setLoading(true);
    clearError();

    let loginSessionCreated = false;
    const previousPersistence = isAuthSessionPersistenceEnabled();
    try {
      setAuthSessionPersistence(false);
      setEmail(normalizedEmail);
      const captchaToken = await requestCaptchaToken(captchaNodeRef.current, captchaWidgetIdRef);
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
        options: captchaToken ? { captchaToken } : undefined,
      });
      if (signInError) throw signInError;
      loginSessionCreated = Boolean(data?.session?.access_token || data?.user?.id);

      const userId = data.user.id;
      const profile = await loadUserProfile(userId);
      if (profile.employment_status === false) throw createAuthError(AUTH_NOTICE.ACCOUNT_INACTIVE);

      const access = { userId, role: profile.role };
      const factorId = await getPendingMfaFactorId(profile, userId);
      if (factorId) {
        // The session stays non-persistent until the code is verified.
        setPassword("");
        setMfaStep({ ...access, factorId, previousPersistence });
      } else {
        grantAccess(access);
      }
    } catch (loginError) {
      // A rejected password attempt must not sign out an already-open session:
      // clean up only a session created by this login if a later check fails.
      if (loginSessionCreated) await discardCandidateSession(previousPersistence);
      else setAuthSessionPersistence(previousPersistence);

      const errorCode = getLoginErrorCode(loginError);
      setError(getAuthFeedbackMessage(errorCode));
      setFieldErr(errorCode === AUTH_NOTICE.INVALID_CREDENTIALS);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyCode = async (code) => {
    setLoading(true);
    clearError();
    try {
      const { error: mfaError } = await supabase.auth.mfa.challengeAndVerify({ factorId: mfaStep.factorId, code });
      if (mfaError) throw mfaError;
      window.dispatchEvent(new CustomEvent("neonprint:mfa-verified", { detail: { userId: mfaStep.userId } }));
      grantAccess(mfaStep);
    } catch (mfaError) {
      const errorCode = getLoginErrorCode(mfaError);
      setError(errorCode === AUTH_NOTICE.INVALID_CREDENTIALS ? INVALID_CODE_MESSAGE : getAuthFeedbackMessage(errorCode));
    } finally {
      setLoading(false);
    }
  };

  const cancelMfa = async () => {
    setLoading(true);
    await discardCandidateSession(mfaStep.previousPersistence);
    setMfaStep(null);
    clearLoginFields();
    setLoading(false);
  };

  return (
    <LoginShell>
      {/* Outside the forms: the captcha widget must survive a change of step. */}
      <div ref={captchaNodeRef} aria-hidden="true" hidden />

      {pendingNavigation && <LoginSuccess />}

      {mfaStep && <LoginCodeForm loading={loading} error={error} onChange={clearError} onSubmit={handleVerifyCode} onCancel={cancelMfa} />}

      {!pendingNavigation && !mfaStep && (
        <>
          <div className="login-heading">
            <span className="login-badge">Sistema interno</span>
            <h1>Iniciar sesión</h1>
          </div>
          {error && <LoginError>{error}</LoginError>}
          <form className="login-form" onSubmit={handleLogin} noValidate autoComplete="off">
            <LoginField
              id="np-email" label="Correo electrónico" icon="mail" type="email" placeholder="usuario@empresa.com"
              name="np-login-identifier" autoComplete="off" readOnly={!unlockedFields.email}
              inputRef={emailInputRef} value={email} hasError={fieldErr}
              onFocus={() => unlockLoginField("email", emailInputRef, setEmail)}
              onBlur={() => setEmail((current) => normalizeEmailForAuth(current))}
              onChange={(e) => { unlockLoginField("email", emailInputRef, setEmail); setEmail(e.target.value); clearError(); }}
            />
            <LoginField
              id="np-pass" label="Contraseña" icon="lock" type={showPassword ? "text" : "password"} placeholder="Tu contraseña"
              name="np-login-secret" autoComplete="new-password" readOnly={!unlockedFields.password}
              autoCapitalize="none" spellCheck={false}
              inputRef={passwordInputRef} value={password} hasError={fieldErr}
              onFocus={() => unlockLoginField("password", passwordInputRef, setPassword)}
              onChange={(e) => { unlockLoginField("password", passwordInputRef, setPassword); setPassword(e.target.value); clearError(); }}
              action={(
                <button className="login-reveal" type="button" aria-controls="np-pass" onClick={() => setShowPassword((current) => !current)}>
                  {showPassword ? "Ocultar" : "Mostrar"} <span className="sr-only">contraseña</span>
                </button>
              )}
            />
            <LoginSubmit loading={loading}>Acceder al sistema</LoginSubmit>
          </form>
          <button className="login-link" type="button" aria-expanded={showHelp} onClick={() => setShowHelp((current) => !current)}>¿Olvidaste tu contraseña?</button>
          {showHelp && <p className="login-help">Pídele a Administración que te asigne una nueva. Ellos la cambian desde el panel.</p>}
        </>
      )}
    </LoginShell>
  );
}
