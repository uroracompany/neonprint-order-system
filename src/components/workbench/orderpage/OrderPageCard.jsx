// A white card of the page: its title, what goes beside it and its content. What is dragged over the card is for the place of
// files that it has (DropField). `note` makes it yellow.
export default function OrderPageCard({ title, aside = null, ref, note = false, className = "", children }) {
  return (
    <section className={`op-card ${note ? "is-note " : ""}${className}`.trimEnd()} ref={ref} aria-label={title} data-drop-scope="">
      <header>
        <h3>{title}</h3>
        {aside}
      </header>
      {children}
    </section>
  );
}
