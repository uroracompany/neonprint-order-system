// What each printer is making and what waits for it. `onChange(item)`: takes a file from its queue, to send it to another one;
// `saving`: a Set of the ones that wait.
import { describeQueue } from "../../utils/productionWork";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import "./PrintersPanel.css";

const NONE = new Set();

export default function PrintersPanel({ queues, saving = NONE, onChange }) {
  return (
    <aside className="pw-printers" aria-label="Impresoras">
      <h2>Impresoras</h2>
      <ul>
        {queues.map(({ printer, machine, waiting }) => (
          <li key={printer.id} className={machine.length ? "is-on" : undefined}>
            <span className="pw-printers__icon"><BoardIcon name={printer.print_type} size={22} strokeWidth={2} /></span>
            <div>
              <b>{printer.name}</b>
              <p>{machine.length ? machine.map((item) => [item.name, item.by].filter(Boolean).join(" · ")).join(", ") : "Libre ahora"}</p>
            </div>
            <small>{describeQueue({ machine: [true], waiting })}</small>
            {waiting.length > 0 && (
              <ul>
                {waiting.map((item) => (
                  <li key={item.id}>
                    <span title={item.name}>{item.name}</span>
                    <button type="button" disabled={saving.has(item.id)} aria-label={`Cambiar de impresora: ${item.name}`} onClick={() => onChange(item)}>Cambiar</button>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </aside>
  );
}
