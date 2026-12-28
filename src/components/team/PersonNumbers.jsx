// The numbers of one person beside what their department does on average, and their history.
// department: one of presentProductivity, person: one of its people. history: its history. period: sayPeriod.
import AdminTiles from "../admin/AdminTiles";
import SmallColumns from "../charts/SmallColumns";
import BoardWindow from "../workbench/BoardWindow";
import { capitalize, sayHistory } from "./sayHistory";

export default function PersonNumbers({ person, department, history, period, onClose }) {
  const { name, stage, unit, measures, average, best } = department;
  // Alone, the average is their own.
  const hasOthers = best && !best.isAlone;
  return (
    <BoardWindow title={person.name} stage={stage} wide onClose={onClose} footer={<div className="bw-buttons bw-buttons--end"><button type="button" className="bw-button" onClick={onClose}>Listo</button></div>}>
      <section className="ad-part">
        <h3>Lo que hizo {period}</h3>
        <AdminTiles tiles={measures.map(({ key, label }) => ({ label, value: person.values[key].text, note: hasOthers ? `En ${name}: ${average[key]}` : "" }))} />
      </section>
      <section className="ad-part">
        <h3>{capitalize(unit[1])}, {history.title.toLowerCase()}</h3>
        <SmallColumns items={person.steps} label={sayHistory(person.name, person.steps)} />
      </section>
    </BoardWindow>
  );
}
