// Sends an order back so that someone corrects it, from Diseño and from Caja. Mount it to open it; `onConfirm` gets the
// reason. `to`: "design" or "sales" (utils/orderReturn.js).
import { getReturnTarget } from "../../utils/orderReturn";
import ReasonWindow from "../workbench/orderforms/ReasonWindow";

const REASONS = {
  design: ["El archivo no es el correcto", "La medida no coincide", "Falta un archivo"],
  sales: ["Falta la medida", "Falta el logo en buena calidad", "Hay que confirmar con el cliente"],
};

export default function ReturnOrderWindow({ order, to = getReturnTarget(order), personName = "", minLength, busy, onClose, onConfirm }) {
  const action = to === "sales" ? "Devolver a quien la creó" : "Devolver a Diseño";
  const receiver = to === "sales" ? personName || "Quien la creó" : personName ? `${personName}, de Diseño,` : "Diseño";
  return (
    <ReasonWindow
      order={order}
      title={action}
      question="¿Qué hace falta?"
      reasons={REASONS[to]}
      minLength={minLength}
      hint={`${receiver} recibe la orden con este motivo.`}
      confirmLabel={action}
      busyLabel="Devolviendo…"
      stage={to}
      onTop
      busy={busy}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
}
