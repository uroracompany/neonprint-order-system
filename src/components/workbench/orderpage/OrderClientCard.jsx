// Whose order it is: the phone, that is copied when pressed, and WhatsApp. `facts`: [[label, value]], what else the section
// knows; the ones without a value do not show.
import { formatPhoneForDisplay } from "../../../utils/clients";
import { getWhatsAppAction } from "../../../utils/orderPresentation";
import CopyBadge from "../CopyBadge";
import BoardIcon from "../orderboard/BoardIcon";
import OrderFacts from "./OrderFacts";
import OrderPageCard from "./OrderPageCard";
import OrderReferences from "./OrderReferences";

export default function OrderClientCard({ order, facts = [] }) {
  const phone = formatPhoneForDisplay(order.client_contact);
  const whatsApp = getWhatsAppAction(order);
  return (
    <OrderPageCard title="Cliente" className="op-client">
      <OrderFacts facts={[["Teléfono", phone && <CopyBadge value={phone} label="el teléfono" />], ...facts]}>
        <OrderReferences order={order} />
      </OrderFacts>
      {whatsApp && (
        <a className="op-button is-main" href={whatsApp.href} target="_blank" rel="noopener noreferrer">
          <BoardIcon name="whatsapp" size={17} />{whatsApp.label}
        </a>
      )}
    </OrderPageCard>
  );
}
