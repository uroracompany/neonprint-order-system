// What happened to an order, one line each, with who did it and when. `events` comes from useOrderEvents;
// `isLate(at)` marks the ones that came too late.
import OrderMoment from "./OrderMoment";
import "./OrderPanel.css";

export default function OrderEvents({ events, isLate }) {
  return (
    <ol className="sp-events">
      {events.map((event, index) => (
        <li key={`${event.at}-${index}`}>
          <span>{event.title}{event.note && <small>{event.note}</small>}</span>
          <small><OrderMoment after={event.who} at={event.at} late={isLate?.(event.at)} /></small>
        </li>
      ))}
    </ol>
  );
}
