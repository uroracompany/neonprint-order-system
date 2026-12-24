import Wordmark from "../../assets/images/login-wordmark.svg";
import LoginArt from "./LoginArt";
import "./login.css";

/** Split screen of the access: the illustration on one side and the given form on the other. */
export default function LoginShell({ children }) {
  return (
    <main className="login-root">
      <section className="login-panel">
        <LoginArt />
        <div className="login-brand">
          <img className="login-brand-logo" src="/favicon-128.png" alt="" width="52" height="52" />
          <img src={Wordmark} alt="NeonPrint" width="119" height="23" />
        </div>
      </section>
      <section className="login-side">
        <div className="login-content">{children}</div>
        <footer className="login-footer">© {new Date().getFullYear()} NeonPrint. Solo para empleados.</footer>
      </section>
    </main>
  );
}
