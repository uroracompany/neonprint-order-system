// What happened to an order, latest first, as one line of time: when, a drawing, what and who. `events` comes from
// useOrderEvents; `isLate(at)` marks the ones that came too late.
import { getMoment } from "../../../utils/orderStage";
import BoardIcon from "../orderboard/BoardIcon";
import "./OrderEvents.css";

// The day is seen once for all that happened in it; a screen reader hears it each time.
function Moment({ at, sameDay, late }) {
  const { day, time } = getMoment(at);
  if (!day) return <span className="oe-when" />;
  return (
    <time className={`oe-when${late ? " is-late" : ""}`} dateTime={at} title={late ? "Después de la fecha de entrega" : undefined}>
      <b className={sameDay ? "oe-again" : undefined}>{day.charAt(0).toUpperCase() + day.slice(1)}</b> <span>{time}</span>
    </time>
  );
}

export default function OrderEvents({ events, isLate }) {
  return (
    <ol className="oe-list">
      {events.map((event, index) => (
        <li key={`${event.at}-${event.title}-${index}`} className={event.returned ? "is-returned" : undefined}>
          <Moment at={event.at} sameDay={index > 0 && getMoment(events[index - 1].at).day === getMoment(event.at).day} late={isLate?.(event.at)} />
          <i className="oe-icon"><BoardIcon name={event.icon} size={16} /></i>
          <div className="oe-what">
            <b>{event.title}</b>
            {event.who && <small>{event.who}</small>}
            {(event.file || event.note) && (
              <p className="oe-note">
                {event.file && <><BoardIcon name="file" size={15} /><span>{event.file}</span></>}
                {event.note && <span>{event.note}</span>}
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
