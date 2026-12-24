// The links under the steps of an open order, one for each page of the panel. The arrows, Home and End move between them.
// - pages: [{ key, label, icon, badge: { tone, label } }]; the ids tie each link to its page.
import BoardIcon from "../orderboard/BoardIcon";
import "./OrderPanel.css";

const getNext = (key, index, total) => {
  if (key === "ArrowRight") return (index + 1) % total;
  if (key === "ArrowLeft") return (index - 1 + total) % total;
  if (key === "Home") return 0;
  return key === "End" ? total - 1 : -1;
};

export default function OrderPanelLinks({ id, pages, current, onPick }) {
  const onKeyDown = (event) => {
    const links = [...event.currentTarget.children];
    const next = links[getNext(event.key, links.indexOf(event.target), links.length)];
    if (!next) return;
    event.preventDefault();
    next.focus();
    next.click();
  };
  return (
    <div className="sp-links" role="tablist" aria-label="Partes de la orden" onKeyDown={onKeyDown}>
      {pages.map(({ key, label, icon, badge }) => (
        <button
          key={key}
          type="button"
          role="tab"
          id={`${id}-link-${key}`}
          aria-controls={`${id}-page-${key}`}
          aria-selected={key === current}
          tabIndex={key === current ? 0 : -1}
          onClick={() => onPick(key)}
          // Whoever drags a file over a link can drop it in its page.
          onDragEnter={() => onPick(key)}
        >
          <BoardIcon name={icon} />
          {`${label} `}
          {badge && <small data-tone={badge.tone}>{badge.label}</small>}
        </button>
      ))}
    </div>
  );
}
