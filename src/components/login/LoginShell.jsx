import LoginArt from "./LoginArt";
import "./login.css";

/** Split screen of the access: the illustration on one side and the given form on the other. */
export default function LoginShell({ children }) {
  return (
    <main className="login-root">
      <section className="login-panel">
        <LoginArt />
        <div className="login-brand">
          <img src="/favicon-128.png" alt="" width="52" height="52" />
          <span>NeonPrint</span>
        </div>
      </section>
      <section className="login-side">
        <div className="login-content">{children}</div>
        <footer className="login-footer">© {new Date().getFullYear()} NeonPrint. Solo para empleados.</footer>
      </section>
    </main>
  );
}
