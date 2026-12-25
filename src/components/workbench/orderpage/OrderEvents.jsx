// What happened to an order, one line each, with who did it and when. `events` comes from useOrderEvents;
// `isLate(at)` marks the ones that came too late.
import { formatMoment } from "../../../utils/orderStage";

// "Hoy, 9:05 a. m."
function Moment({ at, late }) {
  const text = formatMoment(at);
  if (!text) return null;
  return (
    <time dateTime={at} className={late ? "is-late" : undefined} title={late ? "Después de la fecha de entrega" : undefined}>
      {text.charAt(0).toUpperCase() + text.slice(1)}
    </time>
  );
}

export default function OrderEvents({ events, isLate }) {
  return (
    <ol className="op-events">
      {events.map((event, index) => (
        <li key={`${event.at}-${index}`}>
          <span>{event.title}{event.note && <small>{event.note}</small>}</span>
          <small>{event.who}{event.who && formatMoment(event.at) && " · "}<Moment at={event.at} late={isLate?.(event.at)} /></small>
        </li>
      ))}
    </ol>
  );
}
