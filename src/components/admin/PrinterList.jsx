// The printers of the shop, with what each one has to print now, and who shares the work among them. `choice`: what goes first in the bar.
import { useMemo, useState } from "react";
import { useLatestRead } from "../../hooks/useLatestRead";
import useOrdersRealtimeSync from "../../hooks/useOrdersRealtimeSync";
import { useProductionRoom } from "../../hooks/useProductionRoom";
import { listPrinterWork } from "../../services/productionService";
import { countOf } from "../../utils/businessSummaryView";
import { getPrintType } from "../../utils/constants";
import LeaderWindow from "../admin-production/LeaderWindow";
import PrinterWindow from "../admin-production/PrinterWindow";
import { PersonLabel } from "../workbench/PersonOption";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import { doColumn, factColumn, nameColumn } from "./AdminColumns";
import AdminTable from "./AdminTable";
import "../workbench/orderpage/OrderPage.css";
import "./Admin.css";

const REALTIME_TABLES = ["orders", "order_production_files"];
const COLUMNS = [
  nameColumn("Impresora", { icon: "print" }),
  factColumn("type", "Trabaja", (view) => view.type),
  factColumn("now", "Ahora mismo", (view) => view.now, { isTag: true }),
  doColumn("Editar la impresora"),
];

export default function PrinterList({ userId, choice, onMessage }) {
  const { area, printers, people, loaded, failed, refresh } = useProductionRoom();
  const work = useLatestRead(listPrinterWork, { name: "el trabajo de las impresoras" });
  useOrdersRealtimeSync({ userId, scope: "admin-printers", refreshOrders: work.refresh, tables: REALTIME_TABLES });
  // The open window: { key: "leader" } or { key: "printer", printer }, with null for a new one.
  const [dialog, setDialog] = useState(null);
  const views = useMemo(() => printers.map((printer) => {
    const files = (work.data || []).filter((file) => file.printer_id === printer.id).length;
    let now = work.data ? files ? countOf(files, "archivo") : "Libre" : "—";
    if (!printer.is_active) now = "Fuera de uso";
    return { id: printer.id, client: printer.name, order: printer, icon: printer.print_type, type: `${area?.label}, ${getPrintType(printer.print_type)?.label}`, now, primary: { key: "edit", label: "Editar" } };
  }), [area, printers, work.data]);
  const leader = people.find((person) => person.id === area?.leader_id);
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
        <button type="button" className="ob-primary" disabled={!loaded} onClick={() => setDialog({ key: "printer", printer: null })}><BoardIcon name="plus" size={17} strokeWidth={2.6} />Agregar impresora</button>
      </div>
      {loaded && (
        <div className="ad-lead">
          <p>
            {leader
              ? <PersonLabel name={leader.name || leader.email} detail={`Lidera ${area.label} y reparte el trabajo entre las impresoras`} />
              : <span className="po-copy"><b>{area.leader_id ? `Quien lideraba ${area.label} ya no está activo` : `Nadie lidera ${area.label}`}</b><small>Con un líder, todo le llega a una persona, que lo reparte entre las impresoras.</small></span>}
          </p>
          <button type="button" className="op-button" onClick={() => setDialog({ key: "leader" })}>{leader ? "Cambiar líder" : "Elegir líder"}</button>
        </div>
      )}
      <AdminTable
        items="impresoras"
        screen="admin-printers"
        userId={userId}
        columns={COLUMNS}
        views={views}
        loading={!loaded && !failed}
        failed={failed && !loaded}
        onRetry={refresh}
        empty={{ icon: "print", tone: "production", title: "Todavía no hay impresoras", text: "Agrega cada una con el nombre que usan en el taller." }}
        onAction={(_action, printer) => setDialog({ key: "printer", printer })}
      />
      {dialog?.key === "leader" && <LeaderWindow area={area} people={people} onSaved={saved} onClose={closeDialog} />}
      {dialog?.key === "printer" && <PrinterWindow printer={dialog.printer} onSaved={saved} onClose={closeDialog} />}
    </div>
  );
}
