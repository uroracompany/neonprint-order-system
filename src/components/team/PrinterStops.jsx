// How long each printer could not work, and the reason that took the most. stops: presentProductivity().printers.stops.
import Panel from "../admin/Panel";
import NameColumns from "../charts/NameColumns";
import PrinterArt from "./PrinterArt";

export default function PrinterStops({ stops }) {
  return (
    <Panel title="Tiempo parado" hint="Horas de trabajo en que no pudo imprimir, y por qué">
      {stops.length > 0
        ? <NameColumns rows={stops} />
        : <div className="tm-idle"><PrinterArt /><p><b>Ninguna impresora se paró</b>Aquí verás cuál se detuvo, cuántas horas y por qué.</p></div>}
    </Panel>
  );
}
