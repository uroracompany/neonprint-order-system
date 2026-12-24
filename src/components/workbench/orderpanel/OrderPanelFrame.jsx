// The open order of any section, attached to the right edge: where it is, what it needs now, its data and its buttons, which
// never leave the bottom. The section brings its words and its actions, as in the lists:
// - view: the order prepared by its presenter; menu, quick and primary: its actions.
// - nextStep: { tone, title, detail, asks }. With `asks` the notice repeats the main button; `nextStepExtra` goes under it.
// - facts: [[label, value]]; the ones without a value do not show.
// - footer: takes the place of the buttons while the panel asks something.
import BoardWindow from "../BoardWindow";
import { OrderMenu, PrimaryAction, QuickActions } from "../orderboard/OrderActions";
import OrderTracker from "../orderboard/OrderTracker";
import "./OrderPanel.css";

export default function OrderPanelFrame({
  view,
  returned = view.returned,
  menu,
  quick,
  primary,
  onAction,
  onPrimary = onAction,
  nextStep,
  nextStepExtra = null,
  // Between the notice and the data.
  review = null,
  facts,
  footer = null,
  busy = false,
  // While something is being saved the panel stays open.
  locked = busy,
  onClose,
  children,
}) {
  const { order, code } = view;
  return (
    <BoardWindow
      side
      stage={view.stage}
      title={view.client}
      eyebrow={(
        <>
          <span className="ob-code">Orden {code}</span>{view.createdLabel && ` · ${view.createdLabel}`}
          {view.urgent && <span className="ob-urgent">911</span>}
        </>
      )}
      headerActions={menu.length > 0 && <OrderMenu items={menu} order={order} code={code} onAction={onAction} />}
      top={<OrderTracker order={order} returned={returned} />}
      busy={locked}
      onClose={onClose}
      footer={footer || (
        <div className="sp-actions">
          <QuickActions actions={quick} order={order} code={code} onAction={onAction} />
          {primary && <PrimaryAction action={primary} order={order} onAction={onPrimary} busy={busy} />}
        </div>
      )}
    >
      <div className="sp-next" data-tone={nextStep.tone}>
        <div>
          <b>{nextStep.title}</b>
          {nextStep.detail && <p>{nextStep.detail}</p>}
          {nextStepExtra}
        </div>
        {nextStep.asks && primary && !footer && <PrimaryAction action={primary} order={order} onAction={onPrimary} busy={busy} />}
      </div>
      {review}
      <dl className="sp-facts">
        {facts.filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      {children}
    </BoardWindow>
  );
}
