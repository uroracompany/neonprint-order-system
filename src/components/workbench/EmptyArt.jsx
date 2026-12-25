// The small drawing of what is still missing: a sheet with its icon, over two more. For an empty card (OrderEmpty) and for
// the box where a file is put (DropField).
import BoardIcon from "./orderboard/BoardIcon";
import "./EmptyArt.css";

export default function EmptyArt({ icon, small = false }) {
  return <span className={`ea${small ? " ea--small" : ""}`}><i><BoardIcon name={icon} size={small ? 20 : 23} /></i></span>;
}
