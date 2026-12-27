// The initials of whoever has an order: the person who looks in blue, and an icon while it is of nobody or of a whole section.
import { getAvatarInitials } from "../../utils/avatar-initials";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import { PersonAvatar } from "../workbench/PersonOption";
import "./SemiAdmin.css";

export default function HolderAvatar({ name, isMe, myName }) {
  if (isMe) return <span className="po-avatar is-me" aria-hidden="true">{getAvatarInitials(myName)}</span>;
  return name ? <PersonAvatar name={name} /> : <span className="po-avatar is-none" aria-hidden="true"><BoardIcon name="user" size={16} /></span>;
}
