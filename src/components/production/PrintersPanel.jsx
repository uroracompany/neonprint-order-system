// What each printer is making and what waits for it. `picked`: the files that are about to be sent; each printer then has the button
// that receives them, onSend(printer). `onChange(item)`: takes a file from its queue, to send it to another one; `saving`: a Set of
// the ones that wait.
import { countStopped, describeQueue, getPrinterOptions } from "../../utils/productionWork";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import "./PrintersPanel.css";

// The files that wait take the place of "Libre ahora": there is work for it. What is stopped goes first, with its reasons.
function describeState(machine, waiting, stopped) {
  if (stopped.length) return `${countStopped(stopped.length)}: ${[...new Set(stopped.map((item) => item.stop.reason))].join(", ")}`;
  const queue = waiting.length && `${waiting.length} en espera`;
  if (machine.length) return queue ? `Imprimiendo · ${queue}` : "Imprimiendo";
  return queue || "Libre ahora";
}

function QueuedFile({ item, isPrinting = false, children }) {
  return (
    <li data-printing={isPrinting || undefined}>
      <BoardIcon name="file" size={17} strokeWidth={2.1} />
      <span title={item.name}>{item.name}</span>
      {children}
    </li>
  );
}

export default function PrintersPanel({ queues, picked, saving, onSend, onChange, ref }) {
  const types = new Set(picked.map((item) => item.type?.code));
  const best = types.size === 1 ? getPrinterOptions(queues, [...types][0]).find((option) => option.isBest)?.printer : null;
  // Another one also takes them: the type of the file changes to the one of the printer.
  const isOfType = (printer) => picked.every((item) => !item.type || item.type.code === printer.print_type);
  return (
    <aside className="pw-printers" aria-label="Impresoras" ref={ref}>
      <h2>Impresoras</h2>
      {picked.length > 0 && <p className="pw-printers__ask" role="status">{picked.length === 1 ? <>¿A cuál va <b>{picked[0].name}</b>?</> : `¿A cuál van estos ${picked.length} archivos?`}</p>}
      <ul>
        {queues.map(({ printer, machine, waiting, stopped }) => (
          <li key={printer.id} className={machine.length ? "is-on" : undefined}>
            <span className="pw-printers__icon"><BoardIcon name={printer.print_type} size={22} strokeWidth={2} /></span>
            <div>
              <b>{printer.name}</b>
              <p className={stopped.length ? "is-stopped" : undefined}>
                {describeState(machine, picked.length > 0 ? waiting : [], stopped)}
                {printer === best && <em>Sugerida</em>}
              </p>
            </div>
            {picked.length > 0
              ? <button type="button" className={`pw-printers__send${isOfType(printer) ? "" : " is-other"}`} aria-label={`Enviar a ${printer.name}`} onClick={() => onSend(printer)}>Enviar aquí</button>
              : <small>{describeQueue({ machine: [true], waiting })}</small>}
            {machine.length + waiting.length > 0 && (
              <ul>
                {machine.map((item) => <QueuedFile key={item.id} item={item} isPrinting={!item.stop}>{item.by && <small>{item.by}</small>}</QueuedFile>)}
                {waiting.map((item) => (
                  <QueuedFile key={item.id} item={item}>
                    <button type="button" disabled={saving.has(item.id)} aria-label={`Cambiar de impresora: ${item.name}`} onClick={() => onChange(item)}>Cambiar</button>
                  </QueuedFile>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </aside>
  );
}
