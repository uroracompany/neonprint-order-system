// "¿En qué va una orden?": the search that the owner always has in sight, in the header. It answers in one sentence; pressing an
// answer, or Enter for the first one, opens it.
// - found: the orders that match (presentAdminOrder), the most urgent first. isSearching: the older ones are still being looked for.
// - onLook(view): one was chosen. onSeeAll(): all of them in the list.
import { useEffect, useRef, useState } from "react";
import { PersonAvatar } from "../workbench/PersonOption";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import "../workbench/orderboard/OrderBoard.css";
import "./OrderFinder.css";

const SHOWN = 5;

export default function OrderFinder({ search, onSearchChange, found, isSearching, onLook, onSeeAll }) {
  const rootRef = useRef(null);
  const [isOpen, setIsOpen] = useState(false);
  const text = search.trim();
  const isShown = isOpen && Boolean(text);

  useEffect(() => {
    if (!isShown) return undefined;
    const close = (event) => { if (!rootRef.current?.contains(event.target)) setIsOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [isShown]);

  const leave = (then) => {
    onSearchChange("");
    setIsOpen(false);
    then?.();
  };
  const handleKeyDown = (event) => {
    if (event.key === "Escape" && search) {
      event.preventDefault();
      leave();
    }
    if (event.key === "Enter" && found.length) leave(() => onLook(found[0]));
  };

  return (
    <search
      className="ob-root ad-finder"
      ref={rootRef}
      onBlur={(event) => { if (event.relatedTarget && !rootRef.current.contains(event.relatedTarget)) setIsOpen(false); }}
    >
      <label>
        <BoardIcon name="search" size={20} />
        <input
          type="search"
          aria-label="Buscar una orden por nombre, teléfono o número"
          placeholder="¿En qué va una orden? Nombre, teléfono o número"
          autoComplete="off"
          value={search}
          onChange={(event) => { onSearchChange(event.target.value); setIsOpen(true); }}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleKeyDown}
        />
      </label>
      {isShown && (
        <div className="ad-finder__list">
          {found.slice(0, SHOWN).map((view) => (
            <button key={view.id} type="button" onClick={() => leave(() => onLook(view))}>
              <PersonAvatar name={view.client} />
              <span><b>{view.client}</b><small>{view.code}{view.work && ` · ${view.work}`}</small></span>
              <span className="ad-finder__answer"><b>{view.answer}</b><small className={view.delivery.late ? "is-late" : undefined}>{view.deadline}</small></span>
            </button>
          ))}
          {found.length > SHOWN && <button type="button" className="ad-finder__all" onClick={() => leave(onSeeAll)}>Ver las {found.length} órdenes</button>}
          {!found.length && <p role="status">{isSearching ? "Buscando…" : `No hay ninguna orden con «${text}».`}</p>}
        </div>
      )}
    </search>
  );
}
