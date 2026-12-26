// How much a number moved, with its arrow. `note`: { change, text }, from compare; without a change it is only a text.
import BoardIcon from "../workbench/orderboard/BoardIcon";
import "./AdminHome.css";

export default function ChangeNote({ note }) {
  const { change, text } = note;
  return (
    <span className={`ah-change${change > 0 ? " is-up" : change < 0 ? " is-down" : ""}`}>
      {Boolean(change) && <BoardIcon name={change > 0 ? "up" : "down"} size={14} strokeWidth={3} />}
      {text}
    </span>
  );
}
