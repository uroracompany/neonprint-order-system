// The work of the order: the field and the button that saves it. When it cannot be edited it looks the same, with the
// button blocked and a short message that says so.
import BoardIcon from "../workbench/orderboard/BoardIcon";
import OrderWorkCard from "../workbench/orderpage/OrderWorkCard";

const MAX_LENGTH = 5000;

// `work`: what useOrderDescription gives. `isRecord`: the order is over and this only tells what was done.
export default function DesignerOrderWork({ order, editable, work, partRef, isRecord = false }) {
  let label = "Guardar cambios";
  if (work.saving) label = "Guardando…";
  else if (editable && work.justSaved) label = <><BoardIcon name="check" size={15} strokeWidth={3} />Guardado</>;

  return (
    <OrderWorkCard
      order={order}
      partRef={partRef}
      placeholder="Qué se va a hacer, medidas y material"
      empty={{ title: "Sin descripción" }}
      maxLength={MAX_LENGTH}
      readOnly={!editable}
      value={work.text}
      onChange={(event) => work.write(event.target.value)}
      error={work.error}
      message={editable || isRecord ? "" : "La descripción no se puede editar ahora"}
    >
      {!isRecord && <button type="button" className="op-button op-foot is-main" disabled={!work.canSave} onClick={work.save}>{label}</button>}
    </OrderWorkCard>
  );
}
