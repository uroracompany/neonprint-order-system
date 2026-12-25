// The work of the order: the field, always open, and the button that saves it.
import BoardIcon from "../workbench/orderboard/BoardIcon";
import BoardNote from "../workbench/BoardNote";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";

const MAX_LENGTH = 5000;

// `work`: what useOrderDescription gives.
export default function DesignerOrderWork({ order, editable, work, partRef }) {
  const details = [order.material, order.termination_type].map((value) => String(value || "").trim()).filter(Boolean).join(" · ");
  let label = "Guardar cambios";
  if (work.saving) label = "Guardando…";
  else if (work.justSaved) label = <><BoardIcon name="check" size={15} strokeWidth={3} />Guardado</>;

  return (
    <OrderPageCard
      ref={partRef}
      note
      title="Trabajo"
      aside={editable && <button type="button" className="op-button is-main" disabled={!work.canSave} onClick={work.save}>{label}</button>}
    >
      {editable ? (
        <textarea
          className="bw-input bw-textarea op-text"
          aria-label="Descripción del trabajo"
          placeholder="Qué se va a hacer, medidas y material"
          maxLength={MAX_LENGTH}
          value={work.text}
          onChange={(event) => work.write(event.target.value)}
        />
      ) : <p className={work.text ? "op-read" : "bw-muted"}>{work.text || "Sin descripción."}</p>}
      {details && <p className="bw-muted">{details}</p>}
      {work.error && <BoardNote>{work.error}</BoardNote>}
    </OrderPageCard>
  );
}
