// A short list where each one has a bar as long as its amount.
// - rows: [{ key, name, value, text, note }], `text` is the amount as it is read. onSelect(key): the rows are buttons.
// - top: the value of a full bar; without it, the highest one.
// - ages: from light to dark, for amounts that get worse from one row to the next. With `stage`, each bar has the colour of its stage.
import "./charts.css";

export default function HorizontalBars({ rows, ages = false, top = 0, onSelect }) {
  const highest = top || Math.max(...rows.map((row) => row.value), 1);
  return (
    <ul className={`cg-bars${ages ? " cg-bars--ages" : ""}${onSelect ? " cg-bars--buttons" : ""}`}>
      {rows.map(({ key, name, value, text, note, stage }) => {
        const Row = onSelect ? "button" : "div";
        return (
          <li key={key}>
            <Row {...(onSelect ? { type: "button", onClick: () => onSelect(key) } : {})} data-stage={stage}>
              <span className="cg-bars__name">{name}</span>
              <span className="cg-bars__track" aria-hidden="true"><i style={{ width: value > 0 ? `${Math.max(2, (value / highest) * 100)}%` : 0 }} /></span>
              <b>{text}</b>
              {note !== undefined && <small>{note}</small>}
            </Row>
          </li>
        );
      })}
    </ul>
  );
}
