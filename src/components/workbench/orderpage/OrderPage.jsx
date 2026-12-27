// The page of one order, for any section: where it is, its work on the left, and on the right the one dark card that says
// what it needs now. Goes inside BoardPage. The steps are blue, the buttons have the same colours
// as in the lists and the work is on yellow; the rest is white, with red only for what is wrong. The section brings its words and its actions:
// - view: the order prepared by its presenter. actions: its buttons at the top; menu: the rest. `onAction(action, order)`.
// - summary: OrderSummary. notice: over the columns. side: the cards under the summary. history: the last card.
// - layout: "rows" puts all the cards in the same three columns, for a section that has few of them.
import OrderSteps from "./OrderSteps";
import WorkPage from "./WorkPage";

export default function OrderPage({ view, returned = view.returned, layout, actions, menu, onAction, onBack, notice, summary, side, history, children }) {
  const { order, code, client } = view;
  const tags = [
    { label: `Orden ${code}` },
    view.urgent && { label: "911 · Urgente", alert: true },
    order.express && { label: "Express", tone: "express" },
    returned && { label: "Devuelta", alert: true },
  ].filter(Boolean);

  return (
    <WorkPage
      title={client}
      tags={tags}
      documentTitle={`${client} · ${code}`}
      subject={order}
      actions={actions}
      menu={menu}
      menuName={`la orden ${code}`}
      onAction={onAction}
      backLabel="Regresar a las órdenes"
      onBack={onBack}
    >
      <OrderSteps order={order} />
      {notice}
      <div className={`op-grid${layout ? ` op-grid--${layout}` : ""}`}>
        <div className="op-work">{children}</div>
        <aside className="op-side">{summary}{side}</aside>
        {history}
      </div>
    </WorkPage>
  );
}
