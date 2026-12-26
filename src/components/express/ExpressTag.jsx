// Says that an order, or its invoice, is an express one: paid and done at once.
import BoardIcon from "../workbench/orderboard/BoardIcon";
import "./express.css";

export default function ExpressTag() {
  return <span className="ex-tag"><BoardIcon name="bolt" size={12} strokeWidth={2.6} />Express</span>;
}
