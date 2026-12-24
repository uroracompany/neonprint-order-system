// A part of the open order that is always in sight: its title, what goes beside it and its content.
export default function OrderPanelPart({ title, aside = null, ref, className = "", children }) {
  return (
    <section className={`sp-part${className ? ` ${className}` : ""}`} ref={ref} aria-label={title}>
      <header>
        <h3>{title}</h3>
        {aside}
      </header>
      {children}
    </section>
  );
}
