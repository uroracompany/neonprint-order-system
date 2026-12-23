// Titled surface of the workbench (ADR 0008): eyebrow, title, one action on the right, and the section's content.
import { useId } from "react";
import "./WorkbenchPanel.css";

export default function WorkbenchPanel({ eyebrow, title, action = null, className = "", children }) {
  const titleId = useId();
  return (
    <section className={className ? `wb-panel ${className}` : "wb-panel"} aria-labelledby={titleId}>
      <header className="wb-panel__head">
        <div>
          {eyebrow && <span className="wb-panel__eyebrow">{eyebrow}</span>}
          <h2 id={titleId}>{title}</h2>
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}
