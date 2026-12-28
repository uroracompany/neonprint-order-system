// The columns of the table of the team (OrderTable). Each row is one of the people of groupTeam and each group one of its departments.
import { countOf } from "../../utils/businessSummaryView";
import { getAvatarInitials } from "../../utils/avatar-initials";
import ChangeNote from "../admin/ChangeNote";
import BoardIcon from "../workbench/orderboard/BoardIcon";

const NOTHING_YET = "Nada todavía";

const PERSON = {
  key: "person",
  label: "Persona",
  widths: ["minmax(230px, 1.2fr)", "minmax(220px, 1.2fr)", "minmax(200px, 1.2fr)"],
  render: ({ view, onAction }) => (
    <button type="button" className="ob-row__open" aria-label={`Editar a ${view.name}`} onClick={() => onAction(view.person)}>
      <span className="ob-avatar" data-tone={view.stage} aria-hidden="true">{getAvatarInitials(view.name)}</span>
      <span className="ob-row__client">
        <strong>{view.name}{view.area && <em>{view.area}</em>}</strong>
        <span className="ob-row__meta">{view.email}</span>
      </span>
    </button>
  ),
  renderGroup: ({ name, people }) => <><h2>{name}</h2><p>{countOf(people.length, "persona")}</p></>,
};
const DID = {
  key: "did",
  label: "Este mes",
  widths: ["minmax(250px, 1.5fr)", "minmax(230px, 1.4fr)", "minmax(220px, 1.2fr)"],
  render: ({ view: { did, status } }) => {
    if (!did || status) return status;
    if (!did.text) return NOTHING_YET;
    return <><b>{did.text}</b><span className="tm-bar" aria-hidden="true"><i style={{ width: `${Math.round(did.share * 100)}%` }} /></span></>;
  },
  renderGroup: ({ numbers }) => numbers && <><b>{numbers.main.text || NOTHING_YET}</b>{numbers.guests && <small>{numbers.guests} de otras áreas</small>}</>,
};
const MOVE = {
  key: "move",
  label: "Contra el mes anterior",
  widths: ["minmax(170px, 0.7fr)", "160px", "150px"],
  render: ({ view }) => view.did?.move && <ChangeNote note={view.did.move} />,
  renderGroup: ({ numbers }) => numbers?.main.move && <ChangeNote note={numbers.main.move} />,
};
const WAITING = {
  key: "waiting",
  label: "Le esperan",
  widths: ["84px", "84px", "76px"],
  render: ({ view }) => view.did?.waiting,
  renderGroup: ({ numbers }) => numbers?.waiting,
};
const EDIT = {
  key: "edit",
  label: "Editar",
  labelHidden: true,
  widths: ["96px", "96px", "92px"],
  // The whole row opens the person; this only says so.
  render: () => <span aria-hidden="true"><BoardIcon name="edit" size={15} />Editar</span>,
  renderGroup: ({ key, name, unit, onSee }) => unit && <button type="button" className="op-link" aria-label={`Ver la productividad de ${name}`} onClick={() => onSee(key)}>Ver más</button>,
};

/** `hasBefore`: there is a month before to compare with. */
export const getTeamColumns = (hasBefore) => [PERSON, DID, ...(hasBefore ? [MOVE] : []), WAITING, EDIT];
