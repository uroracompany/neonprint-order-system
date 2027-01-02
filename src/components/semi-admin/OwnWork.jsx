// What a Semi-Administrador designed and also makes (ADR 0023), with the screens of Producción: the board of all of it or, with
// `fileId`, the page of one. Goes inside BoardPage; its windows go over it.
// - orders: the ones with files of theirs (getOwnFiles). filter: goes before the search of the board. names: { [id]: name }.
// - newOrders: { [orderId]: { assigned_at } }, the ones that nobody opened yet. review: props of OrderReviewCard for the page.
// - onOpen(order, fileId). onRefresh(): reads the orders again. onMessage: showToast.
import { useMemo } from "react";
import { useShopWork } from "../../hooks/useShopWork";
import { canStopWork, getMachineWork } from "../../utils/productionWork";
import ProductionOrderPage from "../production/ProductionOrderPage";
import SendTo from "../production/SendTo";
import WorkBoard from "../production/WorkBoard";
import WorkWindows from "../production/WorkWindows";
import OrderPageLoading from "../workbench/orderpage/OrderPageLoading";

const UNREAD = new Error("No se pudieron cargar los departamentos.");

export default function OwnWork({ orders, fileId = null, userId, names, newOrders, filter, review, loading = false, onOpen, onBack, onRefresh, onMessage }) {
  const news = useMemo(() => new Map(Object.entries(newOrders || {}).map(([id, receipt]) => [id, receipt.assigned_at])), [newOrders]);
  const shop = useShopWork({ orders, names, ownerId: userId, news, refreshOrders: onRefresh, onMessage });
  const { work, steps } = shop;
  const actions = { ...steps.actions, view: (item) => onOpen(item.order.order, item.id) };
  const handleAction = (key, item, value) => void actions[key](item, value);
  const opened = fileId && work.find((item) => item.id === fileId);

  let content;
  if (!fileId) {
    content = (
      <WorkBoard
        work={work}
        filter={filter}
        showPrinter
        thumbnails={shop.thumbnails}
        movedId={steps.movedId}
        saving={steps.saving}
        downloading={steps.downloading}
        loading={loading || (!shop.loaded && !shop.failed)}
        error={shop.failed ? UNREAD : null}
        onRetry={shop.refresh}
        onAction={handleAction}
        drawShare={(item) => <SendTo item={item} queues={shop.getQueues(item)} busy={steps.saving.has(item.id)} onAction={handleAction} />}
      />
    );
  } else if (!opened) content = <OrderPageLoading />;
  else {
    const { order } = opened.order;
    content = (
      <ProductionOrderPage
        item={opened}
        area={shop.areaOf(opened)}
        isLeader
        own={new Set(work.map((item) => item.id))}
        names={names}
        revision={order.updated_at}
        onAction={handleAction}
        onOpenFile={(id) => onOpen(order, id)}
        onBack={onBack}
        busy={steps.saving.has(opened.id)}
        downloading={steps.downloading.has(opened.id)}
        {...review}
      />
    );
  }
  return (
    <>
      {content}
      <WorkWindows steps={steps} names={names} returns={shop.returns} getOthers={(item) => getMachineWork(work, item).filter(canStopWork)} />
    </>
  );
}
