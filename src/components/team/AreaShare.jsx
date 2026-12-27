// How the work of Producción is divided between its areas. areas: presentProductivity().printers.areas.
import Panel from "../admin/Panel";
import RingChart from "../charts/RingChart";

export default function AreaShare({ areas }) {
  const total = areas.reduce((sum, { value }) => sum + value, 0);
  return (
    <Panel title="Áreas" hint="Dónde se hizo cada archivo">
      <RingChart parts={areas} center={{ value: total.toLocaleString("en-US"), label: total === 1 ? "archivo" : "archivos" }} />
    </Panel>
  );
}
