// "Hoy, 9:05 a. m.", after what it belongs to
import { formatMoment } from "../../../utils/orderStage";

export default function OrderMoment({ after, at }) {
  const text = formatMoment(at);
  return <>{after}{after && text && " · "}{text && <time dateTime={at}>{text.charAt(0).toUpperCase() + text.slice(1)}</time>}</>;
}
