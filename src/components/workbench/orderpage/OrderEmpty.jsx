// What a card of the page shows while its part of the order does not exist: a small drawing, what is missing and, if somebody
// is going to bring it, who. `wide`: in one line, for a card as wide as the page.
import BoardIcon from "../orderboard/BoardIcon";

export default function OrderEmpty({ icon, title, hint, wide = false }) {
  return (
    <div className={`op-empty${wide ? " is-wide" : ""}`}>
      <span className="op-empty__art"><i><BoardIcon name={icon} size={wide ? 20 : 23} /></i></span>
      <p>
        <b>{title}</b>
        {hint && <small>{hint}</small>}
      </p>
    </div>
  );
}
