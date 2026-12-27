// Squares that get darker with the amount. rows: [{ name, values }]. caption: how to read it.
// - columns: [{ label, name, isKey }], `label` goes on top and `name` in what each square says. On a phone only the `isKey` ones have room.
// describe(row, name, value): what each square says.
import "./charts.css";

export default function HeatGrid({ rows, columns, caption, describe }) {
  const highest = Math.max(...rows.flatMap((row) => row.values), 1);
  return (
    <table className="cg-heat">
      <caption>{caption}</caption>
      <thead><tr><td />{columns.map(({ name, label, isKey }) => <th key={name} scope="col" aria-label={name} className={isKey ? "is-key" : undefined}>{label}</th>)}</tr></thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.name}>
            <th scope="row">{row.name}</th>
            {row.values.map((value, index) => (
              <td key={index}><span tabIndex={0} style={{ "--cg-heat": `${Math.round((value / highest) * 100)}%` }}><span className="cg-tip">{describe(row.name, columns[index].name, value)}</span></span></td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
