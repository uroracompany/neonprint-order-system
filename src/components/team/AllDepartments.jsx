// The departments side by side and, below them, the printers. view: presentProductivity. onPart(key): opens a department.
import DepartmentCard from "./DepartmentCard";
import PrinterRanking from "./PrinterRanking";
import PrinterStops from "./PrinterStops";

export default function AllDepartments({ view, onPart }) {
  const { departments, printers } = view;
  return (
    <>
      <section className="tm-cards" aria-label="Los departamentos">
        {departments.map((department) => <DepartmentCard key={department.key} department={department} onOpen={onPart} />)}
      </section>
      <div className="ah-pair">
        <PrinterRanking printers={printers} />
        <PrinterStops stops={printers.stops} />
      </div>
    </>
  );
}
