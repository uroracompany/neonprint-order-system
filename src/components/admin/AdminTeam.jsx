// Equipo: who works in the shop, with what each one did this month, and the way to add, change or stop them.
import { useMemo, useState } from "react";
import { useLatestRead } from "../../hooks/useLatestRead";
import { listTeamWork } from "../../services/adminBusinessService";
import { listEmployees } from "../../services/adminPeopleService";
import { presentPerson, sortTeam } from "../../utils/adminTeamView";
import { countOf } from "../../utils/businessSummaryView";
import BoardNote from "../workbench/BoardNote";
import { PersonLabel } from "../workbench/PersonOption";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import { PrimaryAction } from "../workbench/orderboard/OrderActions";
import OrderPageLoading from "../workbench/orderpage/OrderPageLoading";
import EmployeeWindow from "./EmployeeWindow";
import PersonWindow from "./PersonWindow";
import "../workbench/orderboard/OrderBoard.css";
import "../workbench/orderpage/OrderPage.css";
import "./Admin.css";

const MANAGE = { key: "manage", label: "Administrar" };

export default function AdminTeam({ userId, onMessage }) {
  const team = useLatestRead(listEmployees, { name: "el equipo" });
  const work = useLatestRead(listTeamWork, { name: "el trabajo del equipo" });
  // { key: "person" | "form", id }: `id` of the person, null for a new one.
  const [dialog, setDialog] = useState(null);
  // Without what they did, the people are still shown.
  const isReady = team.data && (work.data || work.failed);
  const views = useMemo(() => (isReady ? sortTeam(team.data.map((person) => presentPerson(person, work.data || []))) : []), [isReady, team.data, work.data]);
  const [showsRetired, setShowsRetired] = useState(false);
  const shown = showsRetired ? views : views.filter((view) => !view.isRetired);
  const retired = views.filter((view) => view.isRetired).length;
  const chosen = dialog?.id ? views.find((view) => view.id === dialog.id) : null;
  const closeDialog = () => setDialog(null);
  const saved = async (message) => {
    await team.refresh();
    closeDialog();
    onMessage(message);
  };

  if (team.failed) return <div className="ob-root"><BoardNote action={{ label: "Reintentar", onClick: team.refresh }}>No se pudo cargar el equipo. Revisa tu conexión.</BoardNote></div>;
  if (!isReady) return <OrderPageLoading />;
  return (
    <div className="ob-root">
      <div className="ad-bar">
        <p>{countOf(views.filter((view) => view.isActive).length, "persona activa", "personas activas")}</p>
        {retired > 0 && <button type="button" className="op-button" aria-pressed={showsRetired} onClick={() => setShowsRetired(!showsRetired)}>{showsRetired ? "Ocultar" : "Ver"} las de baja ({retired})</button>}
        <button type="button" className="ob-primary" onClick={() => setDialog({ key: "form", id: null })}><BoardIcon name="plus" size={17} strokeWidth={2.6} />Agregar empleado</button>
      </div>
      {work.failed && <BoardNote action={{ label: "Reintentar", onClick: work.refresh }}>No se pudo cargar lo que hizo cada uno.</BoardNote>}
      <div className="ob-cards">
        {shown.map((view) => (
          <article key={view.id} className="ob-card ad-person" data-stage={view.stage}>
            <p className="ad-person__top"><PersonLabel name={view.name} detail={view.role} /></p>
            <p className="ad-person__fact"><small>{view.fact.label}</small><strong>{view.fact.value}</strong>{view.fact.note && <small>{view.fact.note}</small>}</p>
            <PrimaryAction action={MANAGE} order={view} onAction={() => setDialog({ key: "person", id: view.id })} />
          </article>
        ))}
      </div>
      {dialog?.key === "person" && chosen && <PersonWindow view={chosen} isMe={chosen.id === userId} onEdit={() => setDialog({ ...dialog, key: "form" })} onSaved={saved} onClose={closeDialog} />}
      {dialog?.key === "form" && <EmployeeWindow person={chosen?.person || null} isMe={chosen?.id === userId} onSaved={saved} onClose={closeDialog} />}
    </div>
  );
}
