// The departments of the shop, one at a time: its printers with what each one has to make now and who shares the work among them
// or, in one that has no printers, its people. `choice`: what goes first in the bar.
import { useMemo, useState } from "react";
import { useLatestRead } from "../../hooks/useLatestRead";
import useOrdersRealtimeSync from "../../hooks/useOrdersRealtimeSync";
import { useShopAreas } from "../../hooks/useShopAreas";
import { listOpenWork } from "../../services/productionService";
import { countOf } from "../../utils/businessSummaryView";
import { getPrintType, getPrintTypes } from "../../utils/constants";
import { countStopped, getAreaPrinters, groupPrinterWork } from "../../utils/productionWork";
import LeaderWindow from "../admin-production/LeaderWindow";
import PrinterWindow from "../admin-production/PrinterWindow";
import { PersonLabel } from "../workbench/PersonOption";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import Segments from "../workbench/Segments";
import { doColumn, factColumn, nameColumn } from "./AdminColumns";
import AdminTable from "./AdminTable";
import "../workbench/orderpage/OrderPage.css";
import "./Admin.css";

const NOW = factColumn("now", "Ahora mismo", (view) => view.now, { isTag: true });
const PRINTER_COLUMNS = [nameColumn("Impresora", { icon: "print" }), factColumn("type", "Imprime", (view) => view.type), NOW, doColumn("Editar la impresora")];
const PEOPLE_COLUMNS = [nameColumn("Persona"), NOW];
const NO_PRINTERS = { icon: "print", tone: "production", title: "Todavía no hay impresoras", text: "Agrega cada una con el nombre que usan en el taller." };
const NO_PEOPLE = { icon: "user", tone: "production", title: "Todavía no hay nadie en este departamento", text: "Agrega a sus empleados en Equipo." };

const getName = (person) => person.name || person.email;
function describeWork(files) {
  if (!files.length) return "Libre";
  const stopped = files.filter((file) => file.stop_reason).length;
  return `${countOf(files.length, "archivo")}${stopped ? `, ${countStopped(stopped)}` : ""}`;
}

function AreaLead({ area, leader, hasPrinters, onChoose }) {
  if (leader) {
    return (
      <>
        <p><PersonLabel name={getName(leader)} detail={`Lidera ${area.label} y reparte el trabajo entre las impresoras`} /></p>
        <button type="button" className="op-button" onClick={onChoose}>Cambiar líder</button>
      </>
    );
  }
  const title = area.leader_id ? `Quien lideraba ${area.label} ya no está activo` : `${area.label} trabaja sin líder`;
  return (
    <>
      <p><span className="po-copy"><b>{title}</b><small>Cada archivo le llega a la persona que elige Diseño.{hasPrinters && " Con un líder, todo le llega a él y lo reparte."}</small></span></p>
      {hasPrinters && <button type="button" className="op-button" onClick={onChoose}>Elegir líder</button>}
    </>
  );
}

export default function AreaList({ userId, choice, onMessage }) {
  const { areas, printers, people, loaded, failed, refresh } = useShopAreas();
  const work = useLatestRead(listOpenWork, { name: "el trabajo de los departamentos" });
  useOrdersRealtimeSync({ userId, scope: "admin-shop", refreshOrders: work.refresh });
  const [areaCode, setAreaCode] = useState("");
  // The open window: { key: "leader" } or { key: "printer", printer }, with null for a new one.
  const [dialog, setDialog] = useState(null);
  const area = areas.find((item) => item.code === areaCode) || areas[0];
  const hasPrinters = getPrintTypes(area?.code).length > 0;
  const team = people.filter((person) => person.role === area?.producer_role);
  const { views, loose } = useMemo(() => {
    const files = (work.data || []).filter((file) => file.production_area_code === area?.code);
    const getNow = (own) => (work.data ? describeWork(own) : "—");
    if (!hasPrinters) {
      const ids = new Set(team.map((person) => person.id));
      return {
        views: team.map((person) => ({ id: person.id, client: getName(person), order: person, now: getNow(files.filter((file) => file.assigned_to === person.id)) })),
        loose: files.filter((file) => !ids.has(file.assigned_to)).length,
      };
    }
    const own = getAreaPrinters(printers, area?.code);
    const groups = groupPrinterWork(files, own);
    const rows = own.map((printer) => ({
      id: printer.id,
      client: printer.name,
      order: printer,
      icon: printer.print_type,
      type: getPrintType(printer.print_type).shortLabel,
      now: printer.is_active ? getNow(groups[printer.id]) : "Fuera de uso",
      primary: { key: "edit", label: "Editar" },
    }));
    return { views: rows, loose: groups.none.length };
  }, [area, hasPrinters, printers, team, work.data]);
  const closeDialog = () => setDialog(null);
  const saved = async (message) => {
    await refresh();
    closeDialog();
    onMessage(message);
  };

  return (
    <div className="ob-root">
      <div className="ad-bar">
        {choice}
        {loose > 0 && <p>{countOf(loose, "archivo")} sin {hasPrinters ? "impresora" : "persona"} todavía</p>}
        {hasPrinters && <button type="button" className="ob-primary" onClick={() => setDialog({ key: "printer", printer: null })}><BoardIcon name="plus" size={17} strokeWidth={2.6} />Agregar impresora</button>}
      </div>
      {loaded && (
        <div className="ad-lead">
          <Segments label="Departamento" options={areas.map(({ code, label }) => ({ value: code, label }))} value={area.code} onChange={setAreaCode} />
          <AreaLead area={area} leader={team.find((person) => person.id === area.leader_id)} hasPrinters={hasPrinters} onChoose={() => setDialog({ key: "leader" })} />
        </div>
      )}
      <AdminTable
        key={area?.code}
        items={hasPrinters ? "impresoras" : "personas"}
        screen="admin-shop"
        userId={userId}
        columns={hasPrinters ? PRINTER_COLUMNS : PEOPLE_COLUMNS}
        views={views}
        loading={!loaded && !failed}
        failed={failed && !loaded}
        onRetry={refresh}
        empty={hasPrinters ? NO_PRINTERS : NO_PEOPLE}
        onAction={(_action, printer) => setDialog({ key: "printer", printer })}
      />
      {dialog?.key === "leader" && <LeaderWindow area={area} people={team} onSaved={saved} onClose={closeDialog} />}
      {dialog?.key === "printer" && <PrinterWindow area={area} printer={dialog.printer} onSaved={saved} onClose={closeDialog} />}
    </div>
  );
}
