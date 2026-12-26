// Producción of Administración (ADR 0010): who leads the area with printers and shares its work, and which printers it has.
// `onMessage(type, text)`: the notice of Administración.
import { useState } from "react";
import { useProductionRoom } from "../../hooks/useProductionRoom";
import { getPrintType } from "../../utils/constants";
import BoardNote from "../workbench/BoardNote";
import { PersonLabel } from "../workbench/PersonOption";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import OrderEmpty from "../workbench/orderpage/OrderEmpty";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import OrderPageLoading from "../workbench/orderpage/OrderPageLoading";
import LeaderWindow from "./LeaderWindow";
import PrinterWindow from "./PrinterWindow";
import "../workbench/orderboard/OrderBoard.css";
import "../workbench/orderpage/OrderPage.css";
import "./AdminProductionModule.css";

export default function AdminProductionModule({ onMessage }) {
  const { area, printers, people, loaded, failed, refresh } = useProductionRoom();
  // The open window: { key: "leader" } or { key: "printer", printer }, with null for a new one.
  const [dialog, setDialog] = useState(null);

  if (!loaded) {
    if (!failed) return <OrderPageLoading />;
    return (
      <div className="ob-root op">
        <BoardNote action={{ label: "Reintentar", onClick: refresh }}>No se pudo cargar Producción. Revisa tu conexión.</BoardNote>
      </div>
    );
  }

  const leader = people.find((person) => person.id === area.leader_id) || null;
  const closeDialog = () => setDialog(null);
  const saved = async (message) => {
    await refresh();
    closeDialog();
    onMessage("success", message);
  };

  return (
    <div className="ob-root op pa-room">
      <OrderPageCard title={`Líder de ${area.label}`}>
        {leader
          ? <p className="pa-leader"><PersonLabel name={leader.name || leader.email} detail={`Recibe todo lo de ${area.label} y lo reparte entre las impresoras.`} /></p>
          : <OrderEmpty icon="user" title={area.leader_id ? "Quien lideraba ya no está activo" : "Nadie lidera el área"} hint="Con un líder, todo le llega a una persona, que lo reparte entre las impresoras." />}
        <button type="button" className={`op-button op-foot${leader ? "" : " is-main"}`} onClick={() => setDialog({ key: "leader" })}>{leader ? "Cambiar líder" : "Elegir líder"}</button>
      </OrderPageCard>
      <OrderPageCard title="Impresoras" aside={<small>{printers.filter((printer) => printer.is_active).length} en uso</small>}>
        {printers.length ? (
          <ul className="pa-printers">
            {printers.map((printer) => (
              <li key={printer.id} className={printer.is_active ? undefined : "is-off"}>
                <span className="pa-printers__icon"><BoardIcon name={printer.print_type} size={22} strokeWidth={2} /></span>
                <p>
                  <b>{printer.name}</b>
                  <small>{getPrintType(printer.print_type)?.label}{!printer.is_active && " · Fuera de uso"}</small>
                </p>
                <button type="button" className="op-button" aria-label={`Editar ${printer.name}`} onClick={() => setDialog({ key: "printer", printer })}>Editar</button>
              </li>
            ))}
          </ul>
        ) : <OrderEmpty icon="print" title="Todavía no hay impresoras" hint="Agrega cada una con el nombre que usan en el taller." />}
        <button type="button" className={`op-button op-foot${printers.length ? "" : " is-main"}`} onClick={() => setDialog({ key: "printer", printer: null })}>
          <BoardIcon name="plus" size={16} strokeWidth={2.4} /> Agregar impresora
        </button>
      </OrderPageCard>
      {dialog?.key === "leader" && <LeaderWindow area={area} people={people} onSaved={saved} onClose={closeDialog} />}
      {dialog?.key === "printer" && <PrinterWindow printer={dialog.printer} onSaved={saved} onClose={closeDialog} />}
    </div>
  );
}
