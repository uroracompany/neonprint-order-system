// The work of the order: the field and the button that saves it. When it cannot be edited it looks the same, with the
// button blocked and a short message that says so.
import BoardIcon from "../workbench/orderboard/BoardIcon";
import BoardNote from "../workbench/BoardNote";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";

const MAX_LENGTH = 5000;

// `work`: what useOrderDescription gives.
export default function DesignerOrderWork({ order, editable, work, partRef }) {
  const details = [order.material, order.termination_type].map((value) => String(value || "").trim()).filter(Boolean).join(" · ");
  let label = "Guardar cambios";
  if (work.saving) label = "Guardando…";
  else if (editable && work.justSaved) label = <><BoardIcon name="check" size={15} strokeWidth={3} />Guardado</>;

  return (
    <OrderPageCard ref={partRef} note title="Trabajo">
      <textarea
        className="bw-input bw-textarea op-text"
        aria-label="Descripción del trabajo"
        aria-describedby={editable ? undefined : "op-work-locked"}
        placeholder={editable ? "Qué se va a hacer, medidas y material" : "Sin descripción"}
        maxLength={MAX_LENGTH}
        readOnly={!editable}
        value={work.text}
        onChange={(event) => work.write(event.target.value)}
      />
      {details && <p className="bw-muted">{details}</p>}
      {work.error && <BoardNote>{work.error}</BoardNote>}
      <div className="op-foot-row">
        {!editable && <p id="op-work-locked">La descripción no se puede editar ahora</p>}
        <button type="button" className="op-button op-foot is-main" disabled={!work.canSave} onClick={work.save}>{label}</button>
      </div>
    </OrderPageCard>
  );
}
