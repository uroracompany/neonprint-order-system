// "Hoy, 9:05 a. m.", after what it belongs to
import { formatMoment } from "../../../utils/orderStage";

export default function OrderMoment({ after, at, late = false }) {
  const text = formatMoment(at);
  return <>{after}{after && text && " · "}{text && <time dateTime={at} className={late ? "is-late" : undefined} title={late ? "Después de la fecha de entrega" : undefined}>{text.charAt(0).toUpperCase() + text.slice(1)}</time>}</>;
}
