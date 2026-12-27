// Cards or table: one button on a narrow board, the two together on the others. viewMode, onChange(mode): useBoardLayout.
import BoardIcon from "./BoardIcon";
import "./OrderBoard.css";

const VIEWS = [
  { id: "table", label: "Ver en tabla", icon: "table" },
  { id: "cards", label: "Ver en cartas", icon: "cards" },
];

export default function ViewSwitch({ viewMode, onChange }) {
  const otherView = VIEWS.find((view) => view.id !== viewMode);
  return (
    <>
      <button type="button" className="ob-pill ob-pill--view" aria-label={otherView.label} onClick={() => onChange(otherView.id)}>
        <BoardIcon name={otherView.icon} />
      </button>
      <div className="ob-views" role="group" aria-label="Forma de ver la lista">
        {VIEWS.map((view) => (
          <button key={view.id} type="button" aria-label={view.label} title={view.label} aria-pressed={viewMode === view.id} onClick={() => onChange(view.id)}>
            <BoardIcon name={view.icon} />
          </button>
        ))}
      </div>
    </>
  );
}
