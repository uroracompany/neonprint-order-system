// "¿Y si…?": moves the orders and the average sale of a month to see what it would leave. base: { orders, average } of now.
// costs: the last ones that were written, or null. onCosts(): to write them.
import { useState } from "react";
import { roundThousands } from "../../utils/businessSummaryView";
import { formatMoney } from "../../utils/money";
import ChangeNote from "../admin/ChangeNote";

const FIELDS = [
  { key: "orders", label: "Órdenes en el mes", step: 5, format: (value) => value.toLocaleString("en-US") },
  { key: "average", label: "Venta promedio", step: 50, format: formatMoney },
];
// Up to half and up to twice of now.
const toStep = (value, step) => Math.max(step, Math.round(value / step) * step);

export default function WhatIf({ base, costs, onCosts }) {
  const start = Object.fromEntries(FIELDS.map(({ key, step }) => [key, toStep(base[key], step)]));
  const [month, setMonth] = useState(start);
  const billedOf = ({ orders, average }) => orders * average;
  const profitOf = (item) => billedOf(item) * (1 - costs.materials_share) - costs.payroll - costs.rent - costs.power - costs.other;
  const compare = (of) => {
    const change = of(month) - of(start);
    return { change, text: change ? `${roundThousands(Math.abs(change))} ${change > 0 ? "más" : "menos"}` : "Igual que ahora" };
  };
  const isMoved = FIELDS.some(({ key }) => month[key] !== start[key]);
  return (
    <div className="an-if">
      <div>
        {FIELDS.map(({ key, label, step, format }) => (
          <label key={key}>
            <span>{label}<b>{format(month[key])}</b></span>
            <input type="range" min={toStep(start[key] / 2, step)} max={start[key] * 2} step={step} value={month[key]} aria-valuetext={format(month[key])} onChange={(event) => { const value = Number(event.target.value); setMonth((current) => ({ ...current, [key]: value })); }} />
          </label>
        ))}
        {isMoved && <button type="button" className="op-link" onClick={() => setMonth(start)}>Volver a lo de ahora</button>}
      </div>
      <dl>
        <div><dt>Facturarías al mes</dt><dd>{roundThousands(billedOf(month))}</dd><dd><ChangeNote note={compare(billedOf)} /></dd></div>
        {costs
          ? <div><dt>{profitOf(month) < 0 ? "Te faltarían" : "Ganarías"}</dt><dd>{roundThousands(Math.abs(profitOf(month)))}</dd><dd><ChangeNote note={compare(profitOf)} /></dd></div>
          : <div><dt>Ganarías</dt><dd><button type="button" className="op-link" onClick={onCosts}>Escribe tus gastos para saberlo</button></dd></div>}
      </dl>
    </div>
  );
}
