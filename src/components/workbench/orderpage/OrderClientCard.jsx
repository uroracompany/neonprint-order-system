// Whose order it is: the phone, that is copied when pressed, and WhatsApp. `facts`: [[label, value]], what else the section
// knows; the ones without a value do not show. `hasReferences`: false when the section shows them somewhere else.
import { formatPhoneForDisplay } from "../../../utils/clients";
import { getWhatsAppAction } from "../../../utils/orderPresentation";
import CopyBadge from "../CopyBadge";
import BoardIcon from "../orderboard/BoardIcon";
import OrderPageCard from "./OrderPageCard";
import OrderReferences from "./OrderReferences";

export default function OrderClientCard({ order, facts = [], hasReferences = true }) {
  const phone = formatPhoneForDisplay(order.client_contact);
  const whatsApp = getWhatsAppAction(order);
  const rows = [["Teléfono", phone && <CopyBadge value={phone} label="el teléfono" />], ...facts].filter(([, value]) => value);
  return (
    <OrderPageCard title="Cliente" className="op-client">
      <dl>
        {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        {hasReferences && <OrderReferences order={order} />}
      </dl>
      {whatsApp && (
        <a className="op-button op-foot is-main" href={whatsApp.href} target="_blank" rel="noopener noreferrer">
          <BoardIcon name="whatsapp" size={17} />{whatsApp.label}
        </a>
      )}
    </OrderPageCard>
  );
}
