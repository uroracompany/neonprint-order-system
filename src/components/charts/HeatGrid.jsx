// Squares that get darker with the amount. rows: [{ name, values }]. columns: their names. caption: how to read it.
// describe(row, column, value): what each square says.
import "./charts.css";

export default function HeatGrid({ rows, columns, caption, describe }) {
  const highest = Math.max(...rows.flatMap((row) => row.values), 1);
  return (
    <table className="cg-heat">
      <caption>{caption}</caption>
      <thead><tr><td />{columns.map((column, index) => <th key={index} scope="col">{column}</th>)}</tr></thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.name}>
            <th scope="row">{row.name}</th>
            {row.values.map((value, index) => (
              <td key={index}><span tabIndex={0} style={{ "--cg-heat": `${Math.round((value / highest) * 100)}%` }}><span className="cg-tip">{describe(row.name, columns[index], value)}</span></span></td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
