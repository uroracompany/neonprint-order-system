// Productividad: how much each department, person and printer does in a week, month, quarter or year. part: "all" or the key of a department.
import { useMemo, useState } from "react";
import { usePeriodNumbers } from "../../hooks/usePeriodNumbers";
import { readTeamProductivity } from "../../services/adminBusinessService";
import { DEPARTMENTS } from "../../utils/adminTeamView";
import { presentProductivity } from "../../utils/teamProductivityView";
import NumbersWait from "../analytics/NumbersWait";
import PeriodBar from "../analytics/PeriodBar";
import AllDepartments from "./AllDepartments";
import DepartmentNumbers from "./DepartmentNumbers";
import "../workbench/orderpage/OrderPage.css";
import "../admin/Admin.css";
import "../admin/AdminHome.css";
import "./Team.css";

const PARTS = [{ value: "all", label: "Todos" }, ...DEPARTMENTS.filter(({ unit }) => unit).map(({ key, name }) => ({ value: key, label: name }))];

export default function TeamProductivity({ part, onPart }) {
  const [period, setPeriod] = useState({ kind: "month", step: 0 });
  const { data, failed, isReading, refresh } = usePeriodNumbers(readTeamProductivity, period.kind, period.step, "la productividad del equipo");
  const view = useMemo(() => data && presentProductivity(data.numbers, data), [data]);

  let content;
  if (failed || !view) content = <NumbersWait failed={failed} onRetry={refresh} />;
  else if (part === "all") content = <AllDepartments view={view} onPart={onPart} />;
  else content = <DepartmentNumbers key={part} view={view} department={view.departments.find(({ key }) => key === part)} />;
  return (
    <div className="ob-root ah an" aria-busy={isReading}>
      <PeriodBar label="Departamento" parts={PARTS} part={part} onPart={onPart} period={period} canGoBack={Boolean(view?.range.canGoBack)} onPeriod={setPeriod} />
      {content}
    </div>
  );
}
