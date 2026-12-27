import { useState } from "react";
import { LoginError, LoginField, LoginSubmit } from "./LoginParts";

const CODE_LENGTH = 6;
const formatCode = (digits) => (digits.length > 3 ? `${digits.slice(0, 3)} ${digits.slice(3)}` : digits);

/** Second step of the access for accounts with a verified authenticator app. */
export default function LoginCodeForm({ loading, error, onChange, onSubmit, onCancel }) {
  const [digits, setDigits] = useState("");
  const [isIncomplete, setIsIncomplete] = useState(false);
  const message = isIncomplete ? `El código tiene ${CODE_LENGTH} dígitos.` : error;

  const handleChange = (event) => {
    setDigits(event.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH));
    setIsIncomplete(false);
    onChange();
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (digits.length !== CODE_LENGTH) {
      setIsIncomplete(true);
      return;
    }
    onSubmit(digits);
  };

  return (
    <>
      <div className="login-heading">
        <h1>Confirma que eres tú</h1>
        <p>Escribe el código de {CODE_LENGTH} dígitos que muestra tu aplicación de autenticación.</p>
      </div>
      {message && <LoginError>{message}</LoginError>}
      <form className="login-form" onSubmit={handleSubmit} noValidate>
        <LoginField
          id="np-code" label="Código de verificación" className="login-input-code"
          type="text" inputMode="numeric" autoComplete="one-time-code" placeholder="000 000"
          autoFocus value={formatCode(digits)} hasError={Boolean(message)} disabled={loading} onChange={handleChange}
        />
        <LoginSubmit loading={loading}>Verificar código</LoginSubmit>
      </form>
      <button className="login-link" type="button" disabled={loading} onClick={onCancel}>Usar otra cuenta</button>
    </>
  );
}
