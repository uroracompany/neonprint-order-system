// Personas: everybody by department, and a search that leads straight to the changes of one.
// userId: who looks. onSee(department): its productivity. onMessage(text): what a save says when it ends.
import { useMemo, useState } from "react";
import { useLatestRead } from "../../hooks/useLatestRead";
import { usePeriodNumbers } from "../../hooks/usePeriodNumbers";
import { readTeamProductivity } from "../../services/adminBusinessService";
import { listEmployees } from "../../services/adminPeopleService";
import { groupTeam, presentPerson } from "../../utils/adminTeamView";
import { countOf } from "../../utils/businessSummaryView";
import EmployeeWindow from "../admin/EmployeeWindow";
import BoardNote from "../workbench/BoardNote";
import { PersonLabel } from "../workbench/PersonOption";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import BoardMessage from "../workbench/orderboard/BoardMessage";
import OrderPageLoading from "../workbench/orderpage/OrderPageLoading";
import "../workbench/orderpage/OrderPage.css";
import "../admin/Admin.css";
import "./Team.css";

export default function TeamPeople({ userId, onSee, onMessage }) {
  const team = useLatestRead(listEmployees, { name: "el equipo" });
  const work = usePeriodNumbers(readTeamProductivity, "month", 0, "el trabajo del equipo");
  const [search, setSearch] = useState("");
  const [showsRetired, setShowsRetired] = useState(false);
  // { person }: whose window is open, null for a new one.
  const [dialog, setDialog] = useState(null);
  // Without what they did, the people are still shown.
  const isReady = team.data && (work.data || work.failed);
  const views = useMemo(() => (isReady ? team.data.map((person) => presentPerson(person, work.data?.numbers.people || null)) : []), [isReady, team.data, work.data]);
  const written = search.trim();
  const departments = useMemo(() => groupTeam(views.filter(({ isRetired }) => showsRetired || !isRetired), written), [showsRetired, views, written]);
  const retired = views.filter(({ isRetired }) => isRetired).length;
  const saved = async (message) => {
    await team.refresh();
    setDialog(null);
    onMessage(message);
  };

  if (team.failed) return <div className="ob-root"><BoardNote action={{ label: "Reintentar", onClick: team.refresh }}>No se pudo cargar el equipo. Revisa tu conexión.</BoardNote></div>;
  if (!isReady) return <OrderPageLoading />;
  return (
    <div className="ob-root tm-people">
      <div className="ad-bar">
        <label className="ob-search">
          <BoardIcon name="search" size={20} />
          <input type="search" aria-label="Buscar a un empleado" placeholder="Busca por nombre, correo o departamento" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        {retired > 0 && <button type="button" className="op-button" aria-pressed={showsRetired} onClick={() => setShowsRetired(!showsRetired)}>{showsRetired ? "Ocultar" : "Ver"} las de baja ({retired})</button>}
        <button type="button" className="ob-primary" onClick={() => setDialog({ person: null })}><BoardIcon name="plus" size={17} strokeWidth={2.6} />Agregar empleado</button>
      </div>
      {work.failed && <BoardNote action={{ label: "Reintentar", onClick: work.refresh }}>No se pudo cargar lo que hizo cada uno.</BoardNote>}
      {departments.map(({ key, name, stage, unit, people }) => (
        <section key={key} className="tm-department" data-stage={stage} aria-label={name}>
          <header>
            <h2>{name}</h2>
            <p>{countOf(people.length, "persona")}</p>
            {unit && !written && <button type="button" className="op-link" onClick={() => onSee(key)}>Ver productividad</button>}
          </header>
          <ul>
            {people.map((view) => (
              <li key={view.id}>
                <button type="button" className={view.isActive ? undefined : "is-out"} aria-label={`Editar a ${view.name}`} onClick={() => setDialog({ person: view.person })}>
                  <PersonLabel name={view.name} detail={view.detail} />
                  <i><BoardIcon name="edit" size={16} /></i>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!departments.length && <BoardMessage icon="noResults" tone="quote" title={`No encontramos «${written}»`} text="Revisa cómo está escrito, o búscalo por su correo o su departamento." />}
      {dialog && <EmployeeWindow person={dialog.person} isMe={dialog.person?.id === userId} onSaved={saved} onClose={() => setDialog(null)} />}
    </div>
  );
}
