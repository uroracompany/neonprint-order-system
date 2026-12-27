// The files of one order in Producción for whoever is not of an area, each one with its button. Goes inside BoardPage.
// - work: getProductionWork of its areas. unplaced: how many files have no area yet; onPlace: goes to choose it.
// - saving, downloading: Sets of the files that wait (useFileSteps).
// - getQueues(item): the printers of its area with their work, for what waits for one.
import { STEP, describeWorkPlace, getStepLabel } from "../../utils/productionWork";
import SendTo from "../production/SendTo";
import WorkCard from "../production/WorkCard";
import BoardNote from "../workbench/BoardNote";
import OrderClientCard from "../workbench/orderpage/OrderClientCard";
import OrderPage from "../workbench/orderpage/OrderPage";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import OrderSummary from "../workbench/orderpage/OrderSummary";
import OrderVoucher from "../workbench/orderpage/OrderVoucher";
import OrderWorkCard from "../workbench/orderpage/OrderWorkCard";
import "./HatBar.css";

export default function ProductionHatPage({ view, work, unplaced = 0, thumbnails, movedId, saving, downloading, people, primary = null, getQueues, onAction, onPlace, onPrimary, onBack }) {
  const { order } = view;
  const ready = work.filter((item) => item.step === STEP.DONE).length;
  const isReady = work.length > 0 && ready === work.length;
  const plain = (key, label, item) => <button type="button" className="op-button" disabled={saving.has(item.id)} onClick={() => onAction(key, item)}>{label}</button>;
  const getButtons = (item) => {
    if (item.step === STEP.SHARE) return <SendTo item={item} queues={getQueues(item)} busy={saving.has(item.id)} onAction={onAction} />;
    if (item.step === STEP.DONE) return item.isOpen ? plain("reopen", "Volver a terminación", item) : plain("view", "Ver archivo", item);
    return null;
  };
  return (
    <OrderPage
      view={view}
      actions={[]}
      onAction={onAction}
      onBack={onBack}
      notice={unplaced > 0 && (
        <BoardNote action={{ label: "Elegir área", onClick: onPlace }}>{unplaced === 1 ? "Un archivo no tiene área y nadie lo puede hacer todavía." : `${unplaced} archivos no tienen área y nadie los puede hacer todavía.`}</BoardNote>
      )}
      summary={(
        <OrderSummary
          summary={{ eyebrow: "En Producción", title: isReady ? "Todo está listo" : `${ready} de ${work.length} archivos listos` }}
          checks={work.map((item) => ({ key: item.id, label: item.name, done: item.step === STEP.DONE, state: getStepLabel(item.step) }))}
          delivery={view.delivery}
          primary={primary}
          onPrimary={onPrimary}
        />
      )}
      side={<>{people}<OrderClientCard order={order} hasReferences={false} /></>}
    >
      <OrderPageCard title="Archivos" className="op-wide" aside={<small>Cada uno con su botón, como lo ve quien lo hace</small>}>
        <div className="ht-files">
          {work.map((item) => (
            <WorkCard key={item.id} item={{ ...item, place: describeWorkPlace(item.file) }} thumbnails={thumbnails} showPrinter isMoved={movedId === item.id} busy={saving.has(item.id)} downloading={downloading.has(item.id)} onAction={onAction}>{getButtons(item)}</WorkCard>
          ))}
        </div>
      </OrderPageCard>
      <OrderWorkCard order={order} readOnly value={order.description || ""} empty={{ title: "Sin descripción" }} />
      <OrderPageCard title="Voucher"><OrderVoucher order={order} empty={{ title: "Sin voucher" }} /></OrderPageCard>
    </OrderPage>
  );
}
