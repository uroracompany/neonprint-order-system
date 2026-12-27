// "Mes a mes": what a whole department finished in each of the last months. months: presentProductivity().departments[].months.
import Panel from "../admin/Panel";
import NotYet from "../analytics/NotYet";
import SmallColumns from "../charts/SmallColumns";

const MONTHS_NEEDED = 2;
const MONTHS = { one: "mes", many: "meses", saved: "meses guardados" };

export default function DepartmentMonths({ name, unit, months }) {
  return (
    <Panel title="Mes a mes" hint={`${unit[1].replace(/^./, (letter) => letter.toUpperCase())} de todo ${name}`}>
      {months.length < MONTHS_NEEDED
        ? <NotYet known={months.length} needs={MONTHS_NEEDED} unit={MONTHS} text="Con 2 meses verás si hacen más o menos." />
        : <SmallColumns items={months} label={`${name}: ${months.map((month) => `${month.name}, ${month.text}`).join("; ")}`} />}
    </Panel>
  );
}
