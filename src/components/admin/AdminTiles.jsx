// A few facts side by side in a window: [{ label, value, note, alert }].
import "./Admin.css";

export default function AdminTiles({ tiles }) {
  return (
    <dl className="ad-tiles">
      {tiles.map(({ label, value, note, alert }) => <div key={label}><dt>{label}</dt><dd className={alert ? "is-alert" : undefined}>{value}</dd>{note && <dd className="ad-tiles__note">{note}</dd>}</div>)}
    </dl>
  );
}
