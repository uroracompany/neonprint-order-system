// The numbers of one person beside what their department does on average, and their months.
// department: one of presentProductivity, person: one of its people. period: sayPeriod.
import AdminTiles from "../admin/AdminTiles";
import SmallColumns from "../charts/SmallColumns";
import BoardWindow from "../workbench/BoardWindow";

export default function PersonNumbers({ person, department, period, onClose }) {
  const { name, stage, unit, measures, average, best } = department;
  // Alone, the average is their own.
  const hasOthers = best && !best.isAlone;
  return (
    <BoardWindow title={person.name} stage={stage} wide onClose={onClose} footer={<div className="bw-buttons bw-buttons--end"><button type="button" className="bw-button" onClick={onClose}>Listo</button></div>}>
      <section className="ad-part">
        <h3>Lo que hizo {period}</h3>
        <AdminTiles tiles={measures.map(({ key, label }) => ({ label, value: person.values[key].text, note: hasOthers ? `En ${name}: ${average[key]}` : "" }))} />
      </section>
      {person.months.length > 1 && (
        <section className="ad-part">
          <h3>{unit[1].replace(/^./, (letter) => letter.toUpperCase())} por mes</h3>
          <SmallColumns items={person.months} label={`${person.name}: ${person.months.map((month) => `${month.name}, ${month.text}`).join("; ")}`} />
        </section>
      )}
    </BoardWindow>
  );
}
