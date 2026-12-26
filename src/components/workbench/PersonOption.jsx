// One client or person to choose from a list: initials, name and an optional second line. With `selected` it shows a mark, for lists where one is chosen.
import { getAvatarInitials } from "../../utils/avatar-initials";
import BoardIcon from "./orderboard/BoardIcon";
import "./PersonOption.css";

const TONES = ["quote", "design", "delivery", "production", "sales"];
const toneOf = (name) => TONES[[...String(name)].reduce((total, letter) => total + letter.charCodeAt(0), 0) % TONES.length];

export const PersonAvatar = ({ name }) => <span className="po-avatar" data-tone={toneOf(name)} aria-hidden="true">{getAvatarInitials(name)}</span>;

export function PersonLabel({ name, detail }) {
  return (
    <>
      <PersonAvatar name={name} />
      <span className="po-copy">
        <b>{name}</b>
        {detail && <small>{detail}</small>}
      </span>
    </>
  );
}

export default function PersonOption({ name, detail, selected, disabled = false, onClick }) {
  const isChoice = selected !== undefined;
  return (
    <button
      type="button"
      className={`po${selected ? " is-selected" : ""}`}
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
    >
      <PersonLabel name={name} detail={detail} />
      {isChoice && <span className="po-mark" aria-hidden="true"><BoardIcon name="check" size={14} strokeWidth={3.6} /></span>}
    </button>
  );
}
