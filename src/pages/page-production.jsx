import { Suspense, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import LastFileWindow from "../components/production/LastFileWindow";
import ProblemWindow from "../components/production/ProblemWindow";
import ProductionOrderPage from "../components/production/ProductionOrderPage";
import ShareBoard from "../components/production/ShareBoard";
import TransferWindow from "../components/production/TransferWindow";
import WorkBoard from "../components/production/WorkBoard";
import BoardToast from "../components/workbench/BoardToast";
import BoardBell from "../components/workbench/orderboard/BoardBell";
import BoardPage from "../components/workbench/orderboard/BoardPage";
import OrderPageLoading from "../components/workbench/orderpage/OrderPageLoading";
import Segments from "../components/workbench/Segments";
import { useAuth } from "../hooks/useAuth";
import { useFileSteps } from "../hooks/useFileSteps";
import { forgetKeptState } from "../hooks/useKeptState";
import useNotifications from "../hooks/useNotifications";
import useOrderEventReviews from "../hooks/useOrderEventReviews";
import { useOrderPage } from "../hooks/useOrderPage";
import { useProductionNews } from "../hooks/useProductionNews";
import { useProductionOrders } from "../hooks/useProductionOrders";
import { useProductionThumbnails } from "../hooks/useProductionThumbnails";
import { ALL_PRINTERS, useSavedPrinter } from "../hooks/useSavedPrinter";
import { useToast } from "../hooks/useToast";
import { transferFile } from "../services/productionService";
import { isConfirmedOnPage } from "../utils/confirmedNotifications";
import { getPrintTypes, getProductionAreaForRole, getProductionAreaLabel } from "../utils/constants";
import { lazyWithRetry } from "../utils/lazyWithRetry";
import { getProductionUserDisplayName } from "../utils/productionUserName";
import { STEP, countOpenWork, getProductionWork } from "../utils/productionWork";
import { formatToday } from "../utils/serverTime";
import "../css-components/page-seller.css";
import "../css-components/page-designer.css";
import "../css-components/page-production.css";

// Its charts weigh more than the rest of the page, and few people open it.
const ProductionProfileModule = lazyWithRetry(() => import("../components/production/ProductionProfileModule"));

const LOST_ORDER = "No se pudo abrir la orden. Puede que ya no esté en tu área.";
const VIEW = { SHARE: "share", WORK: "work", PROFILE: "profile" };
const NO_PRINTERS = [];
const NO_WORK = [];

export default function ProductionPage() {
  const navigate = useNavigate();
  const { user, profile, signOut } = useAuth();
  const userId = user?.id;
  const areaCode = getProductionAreaForRole(profile?.role) || "";
  const { orders, returns, area, names, revision, loaded, loading, error, refresh, patchFile } = useProductionOrders(userId, areaCode);
  const { news, markSeen } = useProductionNews(userId);
  const reviews = useOrderEventReviews(userId);
  const notif = useNotifications(userId);
  const [chosenView, setView] = useState(null);
  // What this computer is for: a printer of the room, with what was given to this person without one, or, in an area without a
  // leader, a type of its work.
  const stations = area?.isRoom
    ? area.printers.map(({ id, name, print_type: icon }) => ({ id, label: name, icon, has: (item) => item.printer?.id === id || (!item.file.printer_id && item.file.assigned_to === userId) }))
    : getPrintTypes(areaCode).map(({ code, shortLabel }) => ({ id: code, label: shortLabel, icon: code, has: (item) => item.type?.code === code }));
  const [stationId, setStation] = useSavedPrinter(stations.map(({ id }) => id));
  // The file that is being passed to somebody else.
  const [transferring, setTransferring] = useState(null);
  const [toast, showToast] = useToast();

  const isLeader = Boolean(area?.leaderId) && area.leaderId === userId;
  const view = chosenView || (isLeader ? VIEW.SHARE : VIEW.WORK);
  const changed = useMemo(() => new Set(Object.keys(reviews.pendingByOrder)), [reviews.pendingByOrder]);
  const work = useMemo(
    () => (area ? getProductionWork(orders, { area, people: names, returns: returns || undefined, newOrders: news, changed }) : NO_WORK),
    [area, changed, names, news, orders, returns],
  );
  const thumbnails = useProductionThumbnails(useMemo(() => work.map((item) => item.file.order_file_id).filter(Boolean), [work]));

  // A file opens in its own page, over the board, with the address of its order.
  const openPage = useOrderPage({
    orders,
    ready: loaded,
    onOpen: (order) => {
      const sender = markSeen(order.id);
      if (sender) showToast(`${sender} te pasó este trabajo`);
    },
    onMissing: () => showToast(LOST_ORDER, "error"),
  });
  // From a notification comes only the order: what is still to do goes first.
  const ofOrder = openPage.id ? work.filter((item) => item.file.order_id === openPage.id) : NO_WORK;
  const openItem = ofOrder.find((item) => item.id === openPage.part) || ofOrder.find((item) => item.step !== STEP.DONE) || ofOrder[0] || null;
  const isPageOpen = Boolean(openItem) || (Boolean(openPage.id) && loading);

  // The order stops being new when nothing of it waits where it was.
  const seeOrderAfter = (item) => {
    const orderId = item.file.order_id;
    if (news.has(orderId) && !work.some((other) => other.file.order_id === orderId && other.id !== item.id && other.step === item.step)) markSeen(orderId);
  };
  const steps = useFileSteps({ returns, refresh, patchFile, onMessage: showToast, onForward: seeOrderAfter });
  const transfer = async (teammateId) => {
    const saved = await steps.run(transferring, () => transferFile(transferring.file, teammateId), { done: "Archivo pasado", failure: "No se pudo pasar el archivo." });
    if (!saved) return;
    setTransferring(null);
    openPage.close();
  };

  // Runs the button pressed on a card, a row or the open file.
  const actions = { ...steps.actions, view: (item) => openPage.open(item.order.order, item.id), transfer: setTransferring };
  const handleAction = (key, item, value) => void actions[key](item, value);

  const printers = area?.printers || NO_PRINTERS;
  const station = stations.find(({ id }) => id === stationId);
  const room = area?.isRoom ? work.filter((item) => item.step !== STEP.SHARE) : work;
  const shown = station ? room.filter(station.has) : room;
  const filter = stations.length > 0 && (
    <Segments
      label={area?.isRoom ? "Impresora" : "Tipo"}
      value={stationId}
      onChange={setStation}
      options={[
        { value: ALL_PRINTERS, label: area?.isRoom ? "Toda la sala" : "Todo", count: countOpenWork(room) },
        ...stations.map(({ id, label, icon, has }) => ({ value: id, label, icon, count: countOpenWork(room.filter(has)) })),
      ]}
    />
  );

  const person = getProductionUserDisplayName(user, profile);
  const header = {
    title: `Producción · ${area?.label || getProductionAreaLabel(areaCode)}`,
    person: isLeader ? `${person} · Líder` : person,
    dateLabel: formatToday(),
    onLogout: async () => {
      await signOut();
      forgetKeptState();
      navigate("/");
    },
  };
  const showView = (key, label, icon) => ({ label, icon, active: view === key, onClick: () => setView(key) });
  const listHeader = {
    ...header,
    actions: [
      ...(isLeader ? [showView(VIEW.SHARE, "Repartir", "box"), showView(VIEW.WORK, "Imprimir", "print")] : [showView(VIEW.WORK, "Trabajos", "print")]),
      showView(VIEW.PROFILE, "Mi perfil", "user"),
    ],
    onRefresh: async () => {
      if (!await refresh()) showToast("No se pudo actualizar. Revisa tu conexión.", "error");
    },
  };
  const bell = (
    <BoardBell
      notif={notif}
      toasts={notif.toasts.filter((item) => !isConfirmedOnPage(item, userId))}
      orders={orders}
      onOpenOrder={(order) => openPage.open(order)}
    />
  );
  const board = { thumbnails, saving: steps.saving, downloading: steps.downloading, loading, error, onRetry: refresh, onAction: handleAction };

  return (
    <div className="pd-root">
      <BoardPage covered={isPageOpen} header={{ ...listHeader, notifications: !isPageOpen && bell }}>
        {view === VIEW.PROFILE && <div className="ob-root"><Suspense fallback={<div className="app-route-loading">Cargando...</div>}><ProductionProfileModule authUser={user} fallbackProfile={profile} /></Suspense></div>}
        {view === VIEW.SHARE && <ShareBoard {...board} work={work} printers={printers} />}
        {view === VIEW.WORK && <WorkBoard {...board} work={shown} filter={filter} showPrinter={!station} movedId={steps.movedId} />}
      </BoardPage>
      {isPageOpen && (
        <BoardPage key={openItem?.id || openPage.id} header={{ ...header, notifications: bell }}>
          {openItem ? (
            <ProductionOrderPage
              item={openItem}
              area={area}
              isLeader={isLeader}
              own={new Set(ofOrder.map((item) => item.id))}
              names={names}
              revision={revision}
              canTransfer={!area.isRoom && !openItem.isBlocked && [STEP.TODO, STEP.MACHINE].includes(openItem.step)}
              onAction={handleAction}
              onOpenFile={(fileId) => openPage.open(openItem.order.order, fileId)}
              onBack={openPage.close}
              busy={steps.saving.has(openItem.id)}
              downloading={steps.downloading.has(openItem.id)}
              review={reviews.pendingByOrder[openPage.id] || null}
              onAcknowledgeReview={() => reviews.acknowledgeOrder(openPage.id)}
              acknowledging={reviews.acknowledgingOrderId === openPage.id}
              reviewError={reviews.acknowledgeError}
            />
          ) : <OrderPageLoading />}
        </BoardPage>
      )}
      {steps.delivering && <LastFileWindow item={steps.delivering} returned={returns?.[steps.delivering.file.order_id]} busy={steps.saving.has(steps.delivering.id)} onClose={steps.stopDelivering} onConfirm={steps.deliver} />}
      {steps.reporting && <ProblemWindow item={steps.reporting} busy={steps.saving.has(steps.reporting.id)} onConfirm={steps.report} onClose={steps.stopReporting} />}
      {transferring && <TransferWindow item={transferring} busy={steps.saving.has(transferring.id)} onConfirm={transfer} onClose={() => setTransferring(null)} />}
      {/* A window hides the confirmation of the step before, not what went wrong in it. */}
      <BoardToast toast={(transferring || steps.delivering || steps.reporting) && toast?.type !== "error" ? null : toast} aside={isPageOpen} />
    </div>
  );
}
