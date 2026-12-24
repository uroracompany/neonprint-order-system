// Row of the open order that unfolds. Its content stays mounted, so nothing half-written is lost when it closes.
import { useId, useState } from "react";
import BoardIcon from "../workbench/orderboard/BoardIcon";

export default function OrderPanelSection({ title, summary, children }) {
  const [open, setOpen] = useState(false);
  const contentId = useId();
  return (
    <section className="sp-section">
      <button type="button" className="sp-section__toggle" aria-expanded={open} aria-controls={contentId} onClick={() => setOpen(!open)}>
        <b>{title}</b>
        {summary && <small>{summary}</small>}
        <BoardIcon name="chevron" strokeWidth={2.4} />
      </button>
      <div id={contentId} hidden={!open}>{children}</div>
    </section>
  );
}
