// A few facts side by side in a window: [{ label, value, alert }].
import "./Admin.css";

export default function AdminTiles({ tiles }) {
  return (
    <dl className="ad-tiles">
      {tiles.map(({ label, value, alert }) => <div key={label}><dt>{label}</dt><dd className={alert ? "is-alert" : undefined}>{value}</dd></div>)}
    </dl>
  );
}
