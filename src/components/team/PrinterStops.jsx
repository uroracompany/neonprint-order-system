// How long each printer could not work, and the reason that took the most. stops: presentProductivity().printers.stops.
import Panel from "../admin/Panel";
import HorizontalBars from "../charts/HorizontalBars";

export default function PrinterStops({ stops }) {
  return (
    <Panel title="Tiempo parado" hint="Horas de trabajo en que no pudo imprimir, y por qué">
      {stops.length > 0 ? <HorizontalBars rows={stops} /> : <p className="ah-say">Ninguna impresora se paró en este periodo.</p>}
    </Panel>
  );
}
