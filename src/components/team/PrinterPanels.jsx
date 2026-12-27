// What was printed, in which area and what stopped the machines. printers: presentProductivity().printers.
import AreaShare from "./AreaShare";
import PrinterRanking from "./PrinterRanking";
import PrinterStops from "./PrinterStops";

export default function PrinterPanels({ printers }) {
  const hasAreas = printers.areas.length > 0;
  return (
    <div className={hasAreas ? "tm-three" : "ah-pair"}>
      <PrinterRanking printers={printers} />
      {hasAreas && <AreaShare areas={printers.areas} />}
      <PrinterStops stops={printers.stops} />
    </div>
  );
}
