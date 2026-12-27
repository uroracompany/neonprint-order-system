// The departments side by side, who did the most in each one, and the printers. view: presentProductivity. onPart(key): opens a department.
import { countOf } from "../../utils/businessSummaryView";
import { sayPeriod } from "../../utils/businessPeriods";
import ChangeNote from "../admin/ChangeNote";
import Panel from "../admin/Panel";
import HorizontalBars from "../charts/HorizontalBars";
import PrinterRanking from "./PrinterRanking";

export default function AllDepartments({ view, onPart }) {
  const { departments, printers, range, before } = view;
  const withBest = departments.filter(({ best }) => best);
  return (
    <>
      <Panel title="Los departamentos" hint={`Lo que terminó cada uno ${sayPeriod(range)}. Toca uno para ver a su gente`}>
        <table className="an-table tm-table tm-departments">
          <thead>
            <tr>
              <th scope="col">Departamento</th>
              <th scope="col">Terminó</th>
              {range.hasBefore && <th scope="col">Contra {before}</th>}
              <th scope="col">Por persona</th>
              <th scope="col">Tarda en cada uno</th>
              <th scope="col">Bien y a tiempo</th>
              <th scope="col">Le espera ahora</th>
            </tr>
          </thead>
          <tbody>
            {departments.map(({ key, name, stage, people, done, move, perPerson, time, good, waiting, backlog }) => (
              <tr key={key} data-stage={stage}>
                <th scope="row"><button type="button" onClick={() => onPart(key)}><i aria-hidden="true" /><span>{name}<small>{countOf(people.length, "persona")}</small></span></button></th>
                <td data-label="Terminó"><b>{done}</b></td>
                {range.hasBefore && <td data-label={`Contra ${before}`}><ChangeNote note={move} /></td>}
                <td data-label="Por persona">{perPerson}</td>
                <td data-label="Tarda en cada uno">{time}</td>
                <td data-label="Bien y a tiempo">{good}</td>
                <td data-label="Le espera ahora">{waiting}{backlog && <small>{backlog}</small>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <div className="an-half">
        <Panel title="Quién hizo más" hint="La persona que más terminó en cada departamento">
          {withBest.length > 0
            ? <HorizontalBars top={1} rows={withBest.map(({ key, name, stage, best }) => ({ key, stage, name: best.name, value: best.share, text: best.text, note: best.isAlone ? name : `${name}, ${best.of}` }))} />
            : <p className="ah-say">Nadie ha terminado un trabajo en este periodo.</p>}
        </Panel>
        <PrinterRanking printers={printers} />
      </div>
    </>
  );
}
