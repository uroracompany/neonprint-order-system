// Who has an order, with their initials and what they are doing with it. holder: the one of its view. isBoxed: in the card, with a
// frame. children: what goes at the end.
import HolderAvatar from "./HolderAvatar";
import "./SemiAdmin.css";

export default function OrderHolder({ holder, myName, isBoxed = false, children }) {
  return (
    <div className={`sa-holder${isBoxed ? " sa-holder--box" : ""}${holder.isMe ? " is-me" : ""}`} title={holder.text}>
      <HolderAvatar name={holder.isPerson ? holder.name : ""} isMe={holder.isMe} myName={myName} />
      <p><b>{holder.name}</b><small>{holder.text}</small></p>
      {children}
    </div>
  );
}
