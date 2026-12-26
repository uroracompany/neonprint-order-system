// The four numbers beside the one of the month. `figures`: presentBusiness().figures.
import BoardIcon from "../workbench/orderboard/BoardIcon";
import ChangeNote from "./ChangeNote";

export default function BusinessFigures({ figures }) {
  return (
    <ul className="ah-figures">
      {figures.map(({ key, icon, label, value, note }) => (
        <li key={key}>
          <p><i><BoardIcon name={icon} /></i>{label}</p>
          <strong>{value}</strong>
          <ChangeNote note={note} />
        </li>
      ))}
    </ul>
  );
}
