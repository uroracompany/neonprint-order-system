// The parts of Administración side by side, and what the open one adds to their right. `active`: the id of one of ADMIN_PARTS.
import { useEffect, useRef } from "react";
import { ADMIN_PARTS } from "../../utils/adminTabRoute";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import "./Admin.css";

export default function AdminNav({ active, onChange, children }) {
  const openRef = useRef(null);
  // On a phone they do not all fit: the open one is always in sight.
  useEffect(() => { openRef.current?.scrollIntoView?.({ block: "nearest", inline: "center" }); }, [active]);
  return (
    <div className="ob-root ad-nav">
      <nav aria-label="Partes de Administración">
        {ADMIN_PARTS.map(({ id, label, icon, tabs }) => (
          <button key={id} ref={id === active ? openRef : undefined} type="button" aria-current={id === active ? "page" : undefined} onClick={() => onChange(tabs[0])}>
            <BoardIcon name={icon} />{label}
          </button>
        ))}
      </nav>
      {children}
    </div>
  );
}
