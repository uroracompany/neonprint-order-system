// Section navigation of a workbench (ADR 0008): sits under WorkbenchTopbar in modules with several sections (Admin).
// `sections`: [{ id, label, icon }]; `icon` is an element. On narrow screens the row scrolls sideways and the active
// section is kept in view.
import { useEffect, useRef } from "react";
import "./WorkbenchSectionNav.css";

export default function WorkbenchSectionNav({ sections = [], activeSection, onSectionChange, label = "Secciones" }) {
  const activeRef = useRef(null);

  useEffect(() => {
    const showActive = () => activeRef.current?.scrollIntoView?.({ block: "nearest", inline: "center" });
    showActive();
    // The web font widens the row after the first paint, which could leave the last section cut off.
    document.fonts?.ready?.then(showActive);
  }, [activeSection]);

  return (
    <nav className="wb-section-nav" aria-label={label}>
      {sections.map((section) => {
        const active = section.id === activeSection;
        return (
          <button
            key={section.id}
            ref={active ? activeRef : undefined}
            type="button"
            className={active ? "wb-section-nav__item is-active" : "wb-section-nav__item"}
            aria-current={active ? "page" : undefined}
            onClick={() => onSectionChange(section.id)}
          >
            {section.icon}
            <span>{section.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
