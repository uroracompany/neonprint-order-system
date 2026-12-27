// The printers, from the one that does the most to the one that does the least. printers: presentProductivity().printers.
import { useState } from "react";
import { countOf } from "../../utils/businessSummaryView";
import Panel from "../admin/Panel";
import NameColumns from "../charts/NameColumns";
import Segments from "../workbench/Segments";

export default function PrinterRanking({ printers }) {
  const { rows, measures, apart, unknown, hasWork } = printers;
  const [by, setBy] = useState("files");
  // Another period can lack the one that was chosen.
  const measure = measures.find(({ key }) => key === by) || measures[0];
  const sorted = [...rows].sort((one, other) => other[measure.key] - one[measure.key] || one.name.localeCompare(other.name, "es"));
  const [most, second] = sorted;
  const least = sorted.at(-1);
  return (
    <Panel
      title="Impresoras"
      hint="De la que más hace a la que menos"
      aside={hasWork && measures.length > 1 && <Segments label="Medir las impresoras por" options={measures.map(({ key, label }) => ({ value: key, label }))} value={measure.key} onChange={setBy} />}
    >
      {rows.length > 0 && <NameColumns key={measure.key} rows={sorted.map((row) => ({ key: row.key, name: row.name, value: row[measure.key], text: measure.format(row[measure.key]), note: measure.key === "files" ? row.move?.text : undefined }))} />}
      <div className="ah-say tm-says">
        {!hasWork && <p>Ninguna impresora ha terminado un archivo en este periodo.</p>}
        {hasWork && second && most[measure.key] > second[measure.key] && (
          <p>{measure.says} es <b>{most.name}</b>{sorted.at(-2)[measure.key] > least[measure.key] && <>; la que menos, <b>{least.name}</b></>}.</p>
        )}
        {measure.key === "sold" && <p>En pesos y es una estimación: la factura de cada orden se reparte entre sus archivos.</p>}
        {apart.map(({ name, files, sold }) => <p key={name}><b>{name}</b> no usa impresora fija: {files}{sold && ` y ${sold}`}.</p>)}
        {unknown > 0 && <p>De {countOf(unknown, "archivo")} no se dijo en qué impresora se hizo.</p>}
      </div>
    </Panel>
  );
}
