// What a file waiting for its printer needs: its type and to which printer it goes, inside WorkCard. `queues`: getPrinterQueues.
import { getPrintTypes } from "../../utils/constants";
import { describeQueue, getPrinterOptions } from "../../utils/productionWork";
import Segments from "../workbench/Segments";
import "./ShareBoard.css";

export default function SendTo({ item, queues, busy, onAction }) {
  const types = getPrintTypes(item.file.production_area_code).map((type) => ({ value: type.code, label: type.shortLabel, icon: type.code }));
  const options = getPrinterOptions(queues, item.type?.code);
  const best = options.find((option) => option.isBest);
  return (
    <>
      <Segments label={`Tipo de ${item.name}`} options={types} value={item.type?.code} disabled={busy} onChange={(type) => onAction("type", item, type)} />
      <div className="pw-send" role="group" aria-label={`Enviar ${item.name} a`}>
        <span>Enviar a{best && <small>Sugerida: {best.printer.name}</small>}</span>
        {options.length ? (
          <div>
            {options.map(({ printer, ...queue }) => (
              <button key={printer.id} type="button" disabled={busy || item.isBlocked} onClick={() => onAction("assign", item, printer)}>
                {printer.name}<small>{describeQueue(queue)}</small>
              </button>
            ))}
          </div>
        ) : <p>No hay impresoras de este tipo. Administración las agrega.</p>}
      </div>
    </>
  );
}
