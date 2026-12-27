const ICONS = {
  mail: "M6 5h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zM4 7l8 6 8-6",
  lock: "M7 11h10a3 3 0 0 1 3 3v4a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-4a3 3 0 0 1 3-3zM8 11V7a4 4 0 0 1 8 0v4",
  alert: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 8v4M12 16h.01",
  arrow: "M5 12h14M13 6l6 6-6 6",
};

const LoginIcon = ({ name }) => (
  <svg className="login-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={ICONS[name]} />
  </svg>
);

/** `action` is an optional control shown inside the field, on the right. */
export const LoginField = ({ id, label, icon, action, inputRef, hasError, className = "", ...inputProps }) => (
  <div className="login-field">
    <label htmlFor={id}>{label}</label>
    <div className="login-field-box">
      {icon && <LoginIcon name={icon} />}
      <input
        id={id}
        ref={inputRef}
        className={`login-input ${icon ? "has-icon " : ""}${action ? "has-action " : ""}${className}`}
        aria-invalid={hasError || undefined}
        {...inputProps}
      />
      {action}
    </div>
  </div>
);

export const LoginSubmit = ({ loading, children }) => (
  <button className="login-submit" type="submit" disabled={loading}>
    <span>{loading ? "Verificando…" : children}</span>
    <span className="login-submit-icon">{loading ? <span className="login-spinner" /> : <LoginIcon name="arrow" />}</span>
  </button>
);

export const LoginError = ({ children }) => (
  <div className="login-error" role="alert">
    <LoginIcon name="alert" />
    <span>{children}</span>
  </div>
);

export const LoginSuccess = () => (
  <div className="login-success" role="status">
    <svg width="84" height="84" viewBox="0 0 84 84" fill="none" aria-hidden="true">
      <circle cx="42" cy="42" r="39" stroke="#1BB4E9" strokeWidth="5" />
      <circle cx="42" cy="42" r="31" stroke="#E8399A" strokeWidth="5" />
      <circle cx="42" cy="42" r="23" fill="#FFE600" />
      <path d="M32 43l7 7 14-15" stroke="#091127" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
    <h1>Acceso concedido</h1>
    <p>Abriendo tu área de trabajo…</p>
  </div>
);
