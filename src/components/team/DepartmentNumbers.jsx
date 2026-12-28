// Everything of one department: its four numbers, how much each person does, its history, how it is divided and, in Producción, its printers.
// view: presentProductivity. department: one of its departments.
import { useState } from "react";
import { sayPeriod } from "../../utils/businessPeriods";
import BusinessFigures from "../admin/BusinessFigures";
import ChangeNote from "../admin/ChangeNote";
import Panel from "../admin/Panel";
import HorizontalBars from "../charts/HorizontalBars";
import RingChart from "../charts/RingChart";
import { PersonAvatar } from "../workbench/PersonOption";
import Segments from "../workbench/Segments";
import PersonNumbers from "./PersonNumbers";
import PrinterPanels from "./PrinterPanels";
import WorkHistory from "./WorkHistory";

const DRAWN = 3;
const MANY = 6;

export default function DepartmentNumbers({ view, department }) {
  const { range, before, history, printers } = view;
  const { key: part, name, people, measures, figures, split, best, again } = department;
  const [by, setBy] = useState(measures[0].key);
  const [openId, setOpenId] = useState(null);
  const drawn = measures.slice(0, DRAWN);
  // Another period can lack the one that was chosen.
  const measure = drawn.find(({ key }) => key === by) || drawn[0];
  const sorted = [...people].sort((one, other) => other.values[measure.key].value - one.values[measure.key].value);
  const open = people.find(({ id }) => id === openId);
  return (
    <>
      <div className="an-figures"><BusinessFigures figures={figures} /></div>
      <div className={split ? `tm-three${people.length > MANY ? " is-tall" : ""}` : "ah-pair"}>
        <Panel title="Cuánto hace cada uno" hint="Toca a una persona para ver lo suyo" aside={<Segments label="Medir por" options={drawn.map(({ key, label }) => ({ value: key, label }))} value={measure.key} onChange={setBy} />}>
          {people.length > 0
            ? <HorizontalBars key={measure.key} onSelect={setOpenId} rows={sorted.map((person) => ({ key: person.id, name: person.name, ...person.values[measure.key] }))} />
            : <p className="ah-say">Nadie trabaja en {name} todavía.</p>}
          {best && !best.isAlone && (
            <div className="ah-say tm-says">
              <p><b>{best.name}</b> hizo {best.says}.</p>
              {again && <p>A <b>{again.name}</b> le devolvieron {again.count} de {again.of}.</p>}
            </div>
          )}
        </Panel>
        <WorkHistory history={history} department={department} />
        {split && <Panel title={split.title} hint={split.hint}><RingChart parts={split.parts} center={split.center} /></Panel>}
      </div>
      {part === "production" && <PrinterPanels printers={printers} />}
      {people.length > 0 && (
        <Panel title="Persona por persona" hint={`Lo que hizo cada uno ${sayPeriod(range)}`}>
          <table className="an-table tm-table">
            <thead>
              <tr>
                <th scope="col">Persona</th>
                {measures.map(({ key, label }) => <th key={key} scope="col">{label}</th>)}
                <th scope="col">Le espera ahora</th>
                {range.hasBefore && <th scope="col">Contra {before}</th>}
              </tr>
            </thead>
            <tbody>
              {people.map((person) => (
                <tr key={person.id}>
                  <th scope="row"><button type="button" onClick={() => setOpenId(person.id)}><PersonAvatar name={person.name} /><span>{person.name}{person.area && <small>{person.area}</small>}</span></button></th>
                  {measures.map(({ key, label }, index) => <td key={key} data-label={label}>{index ? person.values[key].text : <b>{person.values[key].text}</b>}</td>)}
                  <td data-label="Le espera ahora">{person.waiting || 0}</td>
                  {range.hasBefore && <td data-label={`Contra ${before}`}><ChangeNote note={person.move} /></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
      {open && <PersonNumbers person={open} department={department} history={history} period={sayPeriod(range)} onClose={() => setOpenId(null)} />}
    </>
  );
}
