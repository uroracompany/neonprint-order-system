// Says what is wrong with one file of Producción (ADR 0018). Mount it to open it. `onConfirm(problem)`.
import { shortenFileName } from "../../utils/fileValidation";
import ReasonWindow from "../workbench/orderforms/ReasonWindow";

const REASONS = ["El archivo no abre", "La medida está mal", "Se ve con mala calidad", "No es de este departamento"];

export default function ProblemWindow({ item, busy = false, onConfirm, onClose }) {
  const { order } = item.order;
  return (
    <ReasonWindow
      order={order}
      title="Tengo un problema"
      question={`¿Qué pasa con ${shortenFileName(item.name)}?`}
      reasons={REASONS}
      placeholder="Escribe qué hay que corregir"
      hint={`${order.designer_id ? "Diseño" : "Ventas y Administración"} recibe un aviso. Este archivo espera su respuesta en Por hacer; los demás siguen.`}
      confirmLabel={order.designer_id ? "Devolver a Diseño" : "Avisar"}
      busyLabel="Enviando…"
      stage="production"
      busy={busy}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
}
