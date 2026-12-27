// What makes an order go before the others, beside its number: 911 and Express. `view`: what the presenter of any section returns.
import ExpressTag from "../../express/ExpressTag";
import "./OrderBoard.css";

export default function OrderMarks({ view }) {
  return (
    <>
      {view.urgent && <span className="ob-urgent">911</span>}
      {view.order.express && <ExpressTag />}
    </>
  );
}
