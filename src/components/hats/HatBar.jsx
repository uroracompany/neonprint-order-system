// The role Administración is using in an open order, over its page. It starts in the one of the stage the order is in, and can
// go back to any that the order went through.
// - roles: [{ key, label }], in their order; now: the one of the stage; value: the one in use. holder: who has the order, in words,
//   and `isOver`, when it was delivered and nobody has it.
import { useEffect, useRef } from "react";
import Segments from "../workbench/Segments";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import "./HatBar.css";

export default function HatBar({ roles, now, value, holder, isOver, onChange, onManage }) {
  const nameOf = (key) => roles.find((role) => role.key === key)?.label;
  const changeRef = useRef(null);
  // On a phone the roles do not fit: the one in use stays in sight.
  useEffect(() => { changeRef.current?.querySelector("[aria-pressed=true]")?.scrollIntoView?.({ block: "nearest", inline: "nearest" }); }, [value]);
  const isBack = value !== now;
  return (
    <section className="ob-root" aria-label="Tu rol en esta orden">
      <div className="ht" data-stage={value}>
        <p role="status">
          <b>Rol de {nameOf(value)}</b>
          <small>{isBack && !isOver ? `La orden sigue en ${nameOf(now)}` : holder}</small>
        </p>
        {roles.length > 1 && (
          <div ref={changeRef} className="ht__change">
            <span aria-hidden="true">Cambiar rol</span>
            <Segments label="Cambiar rol" value={value} onChange={onChange} options={roles.map((role) => ({ value: role.key, label: role.label, count: role.key === now ? "ahora" : undefined }))} />
          </div>
        )}
        <button type="button" className="op-button" onClick={onManage}><BoardIcon name="goal" size={17} />Administrar</button>
      </div>
    </section>
  );
}
