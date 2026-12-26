// A white box of Inicio: its title, what it says in short and what goes beside it.
import "./AdminHome.css";

export default function Panel({ title, hint, aside, children }) {
  return (
    <section className="ah-panel" aria-label={title}>
      <header>
        <div>
          <h2>{title}</h2>
          {hint && <p>{hint}</p>}
        </div>
        {aside}
      </header>
      {children}
    </section>
  );
}
