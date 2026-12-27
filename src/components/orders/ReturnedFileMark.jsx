// Goes with an order that waits for whoever designed it, because Producción sent back one of its files. Its card or its row turns
// red and moves until it is answered (ReturnedFileMark.css).
import BoardIcon from "../workbench/orderboard/BoardIcon";
import "./ReturnedFileMark.css";

export default function ReturnedFileMark() {
  return <span className="rf-mark"><BoardIcon name="bell" size={20} strokeWidth={2.3} /><span className="ob-sr-only">Producción devolvió un archivo</span></span>;
}
