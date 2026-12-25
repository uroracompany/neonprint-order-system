// What a card of the page shows while its part of the order does not exist: a small drawing, what is missing and, if somebody
// is going to bring it, who. `wide`: in one line, for a card as wide as the page.
import EmptyArt from "../EmptyArt";

export default function OrderEmpty({ icon, title, hint, wide = false }) {
  return (
    <div className={`op-empty${wide ? " is-wide" : ""}`}>
      <EmptyArt icon={icon} small={wide} />
      <p>
        <b>{title}</b>
        {hint && <small>{hint}</small>}
      </p>
    </div>
  );
}
