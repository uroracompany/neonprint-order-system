// What a whole department did, month by month. While there are not enough months, week by week or day by day, and it says so.
// history: presentProductivity().history. department: one of its departments.
import { countOf } from "../../utils/businessSummaryView";
import Panel from "../admin/Panel";
import SmallColumns from "../charts/SmallColumns";
import { capitalize, sayHistory } from "./sayHistory";

export default function WorkHistory({ history, department }) {
  const { name, unit, steps } = department;
  return (
    <Panel title={history.title} hint={`${capitalize(unit[1])} de todo ${name}`}>
      <SmallColumns items={steps} label={sayHistory(name, steps)} />
      {history.missing > 0 && <p className="ah-say">{history.missing === 1 ? "Falta" : "Faltan"} <b>{countOf(history.missing, "mes", "meses")}</b> para verlo mes a mes.</p>}
    </Panel>
  );
}
