// The columns of the tables of Administración (AdminTable). On a phone each fact goes with its name beside it.
import { PersonAvatar } from "../workbench/PersonOption";
import { PrimaryAction } from "../workbench/orderboard/OrderActions";
import BoardIcon from "../workbench/orderboard/BoardIcon";

const WIDE = ["minmax(220px, 1.5fr)", "minmax(200px, 1.5fr)", "minmax(170px, 1.5fr)"];
const FACT = ["minmax(130px, 1fr)", "minmax(120px, 1fr)", "minmax(100px, 1fr)"];

/** Who or what each row is: `view.client`, with `view.detail` under it. A person has their initials and a thing an icon. */
export const nameColumn = (label, { icon } = {}) => ({
  key: "client",
  label,
  widths: WIDE,
  render: ({ view }) => (
    <span className="ad-name">
      {icon ? <i><BoardIcon name={view.icon || icon} size={19} /></i> : <PersonAvatar name={view.client} />}
      <span><b>{view.client}</b>{view.detail && <small>{view.detail}</small>}</span>
    </span>
  ),
});

/** `read(view)`: the text, or { text, alert }, that goes in a tag with `isTag`. */
export const factColumn = (key, label, read, { isTag = false } = {}) => ({
  key,
  label,
  widths: FACT,
  render: ({ view }) => {
    const found = read(view);
    const { text, alert = false } = typeof found === "object" ? found : { text: found };
    return <><small className="ad-fact">{label}</small><span className={`${isTag ? "op-tag" : "ad-value"}${alert ? " is-alert" : ""}`}>{text}</span></>;
  },
});

/** The button of each row: `view.primary`. */
export const doColumn = (label) => ({
  key: "do",
  label,
  labelHidden: true,
  widths: ["150px", "150px", "140px"],
  render: ({ view, onAction, busy }) => <PrimaryAction action={view.primary} order={view.order} onAction={onAction} busy={busy} />,
});
