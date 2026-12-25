// One file of an order, in a card of its own (an <li>): its first look in a frame, that opens it when pressed, and beside it
// its name and what is known about it.
// - picture: what goes in the frame. details: what goes under the name, after the type, each thing in a <span>.
// - aside: its button or its menu. children: more rows, such as fields. Without them the card is `compact`.
// - note: what went wrong with it.
// - hasEye: false when another button of the card already says that it opens.
import { getFileExtension } from "../../../utils/fileValidation";
import BoardIcon from "../orderboard/BoardIcon";
import "./OrderFileCard.css";

export default function OrderFileCard({ fileName, name = fileName, picture, details, aside, hasEye = true, onView, busy = false, note, children }) {
  const type = getFileExtension(fileName).toUpperCase();
  return (
    <li className={`op-file${children ? "" : " op-file--compact"}`} aria-busy={busy || undefined}>
      <button type="button" className="op-file__preview" aria-label={`Ver ${fileName}`} title="Ver archivo" onClick={onView}>
        {picture}
        {hasEye && <i><BoardIcon name="eye" size={14} strokeWidth={2.2} /></i>}
      </button>
      <div className="op-file__head">
        <div>
          <b title={fileName}>{name}</b>
          <small>
            {type && <span className="op-file__type">{type}</span>}
            {details}
          </small>
        </div>
        {aside}
      </div>
      {children}
      {note}
    </li>
  );
}
