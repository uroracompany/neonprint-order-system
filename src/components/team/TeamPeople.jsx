// Personas: everybody in one table, with a band for each department, and a search that leads straight to the changes of one.
// userId: who looks. onSee(department): its productivity. onMessage(text): what a save says when it ends.
import { useMemo, useState } from "react";
import { useLatestRead } from "../../hooks/useLatestRead";
import { usePeriodNumbers } from "../../hooks/usePeriodNumbers";
import { readTeamProductivity } from "../../services/adminBusinessService";
import { listEmployees } from "../../services/adminPeopleService";
import { groupTeam, presentPerson } from "../../utils/adminTeamView";
import { presentProductivity } from "../../utils/teamProductivityView";
import EmployeeWindow from "../admin/EmployeeWindow";
import BoardNote from "../workbench/BoardNote";
import Segments from "../workbench/Segments";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import BoardMessage from "../workbench/orderboard/BoardMessage";
import OrderTable from "../workbench/orderboard/OrderTable";
import OrderPageLoading from "../workbench/orderpage/OrderPageLoading";
import { getTeamColumns } from "./teamColumns";
import "../workbench/orderpage/OrderPage.css";
import "../admin/Admin.css";
import "./Team.css";

const ALL = "all";

export default function TeamPeople({ userId, onSee, onMessage }) {
  const team = useLatestRead(listEmployees, { name: "el equipo" });
  const work = usePeriodNumbers(readTeamProductivity, "month", 0, "el trabajo del equipo");
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState(ALL);
  const [showsRetired, setShowsRetired] = useState(false);
  // { person }: whose window is open, null for a new one.
  const [dialog, setDialog] = useState(null);
  const everybody = useMemo(() => (team.data || []).map(presentPerson), [team.data]);
  const productivity = useMemo(() => work.data && presentProductivity(work.data.numbers, work.data), [work.data]);
  const written = search.trim();
  const { departments, parts } = useMemo(() => {
    const shown = everybody.filter(({ isRetired }) => showsRetired || !isRetired);
    return {
      departments: groupTeam(shown, { search: written, numbers: productivity?.departments }),
      parts: [{ value: ALL, label: "Todos" }, ...groupTeam(shown).map(({ key, name }) => ({ value: key, label: name }))],
    };
  }, [everybody, productivity, showsRetired, written]);
  const retired = everybody.filter(({ isRetired }) => isRetired).length;
  // A search looks in every department; and the chosen one can be left without people.
  const part = !written && parts.some(({ value }) => value === chosen) ? chosen : ALL;
  const groups = departments
    .filter(({ key }) => part === ALL || key === part)
    // The totals are of the whole department, not of who was found.
    .map((department) => ({ ...department, views: department.people, numbers: written ? null : department.numbers, onSee }));
  const saved = async (message) => {
    await team.refresh();
    setDialog(null);
    onMessage(message);
  };

  if (team.failed) return <div className="ob-root"><BoardMessage icon="offline" tone="returned" title="No pudimos cargar el equipo" text="Revisa tu conexión a internet y vuelve a intentarlo." actions={[{ label: "Reintentar", onClick: team.refresh }]} /></div>;
  // Without what they did, the people are still shown.
  if (!team.data || !(productivity || work.failed)) return <OrderPageLoading />;
  return (
    <div className="ob-root tm-people">
      <div className="ad-bar">
        <Segments label="Departamento" options={parts} value={part} onChange={(value) => { setSearch(""); setChosen(value); }} />
        <label className="ob-search">
          <BoardIcon name="search" size={19} />
          <input type="search" aria-label="Buscar a un empleado" placeholder="Busca por nombre o correo" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <button type="button" className="ob-primary" onClick={() => setDialog({ person: null })}><BoardIcon name="plus" size={17} strokeWidth={2.6} />Agregar empleado</button>
      </div>
      {work.failed && <BoardNote action={{ label: "Reintentar", onClick: work.refresh }}>No se pudo cargar lo que hizo cada uno.</BoardNote>}
      {groups.length > 0
        ? <OrderTable label="Equipo" columns={getTeamColumns(Boolean(productivity?.range.hasBefore))} groups={groups} onAction={(person) => setDialog({ person })} />
        : <BoardMessage icon="noResults" tone="quote" title={`No encontramos «${written}»`} text="Revisa cómo está escrito, o búscalo por su correo o su departamento." />}
      {retired > 0 && <button type="button" className="op-link tm-retired" aria-pressed={showsRetired} onClick={() => setShowsRetired(!showsRetired)}>{showsRetired ? "Ocultar" : "Ver"} las de baja ({retired})</button>}
      {dialog && <EmployeeWindow person={dialog.person} isMe={dialog.person?.id === userId} onSaved={saved} onClose={() => setDialog(null)} />}
    </div>
  );
}
