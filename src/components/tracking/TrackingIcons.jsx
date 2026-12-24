import { ORDER_STATUS } from "../../utils/constants";
import { Icons } from "../../utils/icons";

export function WhatsAppIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 21l2.1-5.4A8.5 8.5 0 1 1 21 11.5z" />
    </svg>
  );
}

function FactoryIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M3 21V9l6 4V9l6 4V4h5v17z" />
    </svg>
  );
}

const STAGE_ICONS = {
  [ORDER_STATUS.PENDING]: Icons.Clipboard,
  [ORDER_STATUS.IN_DESIGN]: Icons.Brush,
  [ORDER_STATUS.IN_QUOTE]: Icons.Money,
  [ORDER_STATUS.IN_PRODUCTION]: FactoryIcon,
  [ORDER_STATUS.IN_TERMINATION]: Icons.Settings,
  [ORDER_STATUS.IN_COMPLETED]: Icons.Package,
  [ORDER_STATUS.IN_DELIVERED]: Icons.Truck,
};

export function StageIcon({ step }) {
  const Icon = step.state === "done" ? Icons.Check : STAGE_ICONS[step.key];
  return <Icon width={20} height={20} aria-hidden="true" />;
}
