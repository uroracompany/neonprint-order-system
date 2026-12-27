// What each colour of a chart is. items: [[name, tone]]; the tones are the ones of charts.css.
import "./charts.css";

export default function ChartKey({ items }) {
  return <p className="cg-key cg-key--wrap">{items.map(([name, tone]) => <span key={name}><i data-cg-tone={tone} />{name}</span>)}</p>;
}
