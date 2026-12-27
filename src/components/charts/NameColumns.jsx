// A column for each thing that has a name, from the highest to the lowest, with its amount over it.
// rows: [{ key, name, value, text, note }], `text` is the amount as it is read. On a phone they go in lines of four.
import "./charts.css";

export default function NameColumns({ rows }) {
  const highest = Math.max(...rows.map((row) => row.value), 1);
  return (
    <ul className="cg-small cg-names">
      {rows.map(({ key, name, value, text, note }, position) => (
        <li key={key}>
          <span className="cg-small__space"><i style={{ height: `${(value / highest) * 100}%`, "--cg-turn": position }}><b>{text}</b></i></span>
          <strong>{name}</strong>
          {note && <small>{note}</small>}
        </li>
      ))}
    </ul>
  );
}
