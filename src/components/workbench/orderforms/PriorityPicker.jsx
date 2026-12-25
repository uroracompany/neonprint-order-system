// The priority of an order, normal or 911: two buttons joined in one, the chosen one filled. `startRef` gets the group and
// not a button, so that a window can start here without a ring around an answer that nobody pressed.
import { useId } from "react";
import BoardIcon from "../orderboard/BoardIcon";

export default function PriorityPicker({ urgent, onChange, disabled = false, startRef }) {
  const labelId = useId();
  return (
    <div className="bw-field">
      <span className="bw-label" id={labelId}>Prioridad</span>
      <div ref={startRef} className="bw-segments" role="group" aria-labelledby={labelId} tabIndex={-1}>
        <button type="button" aria-pressed={!urgent} disabled={disabled} onClick={() => onChange(false)}>
          <BoardIcon name="clock" />Normal
        </button>
        <button type="button" className="is-urgent" aria-pressed={urgent} disabled={disabled} onClick={() => onChange(true)}>
          <BoardIcon name="alert" strokeWidth={2.4} />911 · Urgente
        </button>
      </div>
    </div>
  );
}
