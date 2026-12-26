import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import ProductionOrderPage from "../components/production/ProductionOrderPage";
import ProductionProfileModule from "../components/production/ProductionProfileModule";
import ShareBoard from "../components/production/ShareBoard";
import TransferWindow from "../components/production/TransferWindow";
import WorkBoard from "../components/production/WorkBoard";
import { AssignModal } from "../components/ui/AssignModal";
import BoardToast from "../components/workbench/BoardToast";
import BoardBell from "../components/workbench/orderboard/BoardBell";
import BoardPage from "../components/workbench/orderboard/BoardPage";
import OrderPageLoading from "../components/workbench/orderpage/OrderPageLoading";
import Segments from "../components/workbench/Segments";
import { useAuth } from "../hooks/useAuth";
import { forgetKeptState } from "../hooks/useKeptState";
import useNotifications from "../hooks/useNotifications";
import useOrderEventReviews from "../hooks/useOrderEventReviews";
import { useOrderPage } from "../hooks/useOrderPage";
import { useProductionNews } from "../hooks/useProductionNews";
import { useProductionOrders } from "../hooks/useProductionOrders";
import { useProductionThumbnails } from "../hooks/useProductionThumbnails";
import { ALL_PRINTERS, useSavedPrinter } from "../hooks/useSavedPrinter";
import { useToast } from "../hooks/useToast";
import { assignPrinter, isLastFile, setFileStatus, setFileType, startFile, transferFile } from "../services/productionService";
import { isConfirmedOnPage } from "../utils/confirmedNotifications";
import { PRODUCTION_FILE_STATUS, getPrintTypes, getProductionAreaForRole, getProductionAreaLabel } from "../utils/constants";
import { openOrderAssetUrl } from "../utils/fileAccess";
import { getOrderActionError } from "../utils/orderStale";
import { getProductionUserDisplayName } from "../utils/productionUserName";
import { STEP, countOpenWork, getProductionWork } from "../utils/productionWork";
import { formatToday } from "../utils/serverTime";
import "../css-components/page-seller.css";
import "../css-components/page-designer.css";
import "../css-components/page-production.css";

const { IN_PRODUCTION, IN_TERMINATION, COMPLETED } = PRODUCTION_FILE_STATUS;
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
  const [type, setType] = useState("all");
  const [printer, setPrinter] = useSavedPrinter(area?.printers || NO_PRINTERS);
  // The window over the page: { key: "deliver" | "transfer", item }.
  const [dialog, setDialog] = useState(null);
  const [saving, setSaving] = useState(false);
  const [movedId, setMovedId] = useState(null);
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

  const closeDialog = () => setDialog(null);

  // Runs one step of a file. `undo`: how to go back, offered beside the confirmation.
  const run = async (item, request, { done, failure, undo = null }) => {
    if (saving) return false;
    setSaving(true);
    const { data, error: stepError } = await request();
    setSaving(false);
    void refresh();
    if (stepError) {
      showToast(String(stepError.message).includes("FILE_STALE")
        ? "Alguien cambió este archivo antes que tú. Ya tienes la versión nueva: inténtalo otra vez."
        : getOrderActionError(stepError, failure, "page-production"), "error");
      return false;
    }
    if (data?.id === item.id) patchFile(data);
    setMovedId(item.id);
    showToast(done, "success", undo && { label: "Deshacer", onClick: undo });
    return true;
  };

  // The order stops being new when nothing of it waits where it was.
  const seeOrderAfter = (item) => {
    const orderId = item.file.order_id;
    if (news.has(orderId) && !work.some((other) => other.file.order_id === orderId && other.id !== item.id && other.step === item.step)) markSeen(orderId);
  };

  const start = async (item) => {
    const saved = await run(item, () => startFile(item.id), {
      done: `${item.name}: en máquina`,
      failure: "No se pudo empezar el trabajo.",
      undo: () => run(item, () => startFile(item.id, false), { done: `${item.name}: por hacer`, failure: "No se pudo deshacer." }),
    });
    if (saved) seeOrderAfter(item);
  };
  const moveTo = (item, status, done, undoStatus) => run(item, () => setFileStatus(item.id, status), {
    done,
    failure: "No se pudo cambiar el paso del archivo.",
    undo: undoStatus && (() => run(item, () => setFileStatus(item.id, undoStatus), { done: `${item.name}: regresó`, failure: "No se pudo deshacer." })),
  });
  const reopen = (item) => moveTo(item, IN_TERMINATION, `${item.name}: en terminación`);
  // The last file of the order sends it to Entrega: who takes it is asked first. What Entrega returned goes back to who had it.
  const finish = async (item) => {
    if (saving) return;
    setSaving(true);
    const { data: isLast, error: lastError } = await isLastFile(item.id);
    setSaving(false);
    if (lastError) {
      showToast(getOrderActionError(lastError, "No se pudo revisar si es el último archivo.", "page-production"), "error");
      return;
    }
    if (isLast && !returns) {
      showToast("No se pudo revisar si Entrega la había devuelto. Inténtalo de nuevo.", "error");
      void refresh();
    } else if (isLast) setDialog({ key: "deliver", item });
    else void moveTo(item, COMPLETED, `${item.name}: listo`, IN_TERMINATION);
  };
  const deliver = async (deliveryId) => {
    const { item } = dialog;
    const saved = await run(item, () => setFileStatus(item.id, COMPLETED, deliveryId), {
      done: `La orden ${item.order.code} pasó a Entrega`,
      failure: "No se pudo enviar la orden a Entrega.",
    });
    if (saved) closeDialog();
  };
  const transfer = async (teammateId) => {
    const saved = await run(dialog.item, () => transferFile(dialog.item.file, teammateId), { done: "Archivo pasado", failure: "No se pudo pasar el archivo." });
    if (!saved) return;
    closeDialog();
    openPage.close();
  };
  const sendTo = async (item, target) => {
    const saved = await run(item, () => assignPrinter(item.id, target.id), {
      done: `${item.name} va para ${target.name}`,
      failure: "No se pudo enviar a la impresora.",
      undo: () => takeBack(item),
    });
    if (saved) seeOrderAfter(item);
  };
  const takeBack = (item) => run(item, () => assignPrinter(item.id, null), { done: `${item.name}: por repartir`, failure: "No se pudo cambiar la impresora." });
  const changeType = async (item, code) => {
    if (saving || item.type?.code === code) return;
    setSaving(true);
    const { data, error: typeError } = await setFileType(item.id, code);
    setSaving(false);
    if (typeError) showToast(getOrderActionError(typeError, "No se pudo cambiar el tipo.", "page-production"), "error");
    else patchFile(data);
    void refresh();
  };
  const download = async (item) => {
    try {
      await openOrderAssetUrl({ url: item.file.url, fileName: item.file.filename, download: true });
    } catch (downloadError) {
      showToast(getOrderActionError(downloadError, "No se pudo descargar el archivo. Inténtalo de nuevo.", "page-production"), "error");
    }
  };
  const goNext = (item) => {
    if (item.step === STEP.TODO) void start(item);
    else if (item.step === STEP.MACHINE) void moveTo(item, IN_TERMINATION, `${item.name}: en terminación`, IN_PRODUCTION);
    else void finish(item);
  };

  // Runs the button pressed on a card, a row or the open file.
  const actions = {
    view: (item) => openPage.open(item.order.order, item.id),
    next: goNext,
    reopen,
    download,
    type: changeType,
    assign: sendTo,
    unassign: takeBack,
    transfer: (item) => setDialog({ key: "transfer", item }),
  };
  const handleAction = (key, item, value) => void actions[key](item, value);

  const printers = area?.printers || NO_PRINTERS;
  // The list that this person chose: one printer of the room, or one type of the area.
  const types = area?.isRoom ? [] : getPrintTypes(areaCode);
  const room = area?.isRoom ? work.filter((item) => item.step !== STEP.SHARE) : work;
  let shown = room;
  let filter = null;
  if (area?.isRoom) {
    if (printer !== ALL_PRINTERS) shown = room.filter((item) => item.printer?.id === printer);
    filter = (
      <Segments
        label="Impresora"
        value={printer}
        onChange={setPrinter}
        options={[
          { value: ALL_PRINTERS, label: "Toda la sala", count: countOpenWork(room) },
          ...printers.map(({ id, name, print_type: icon }) => ({ value: id, label: name, icon, count: countOpenWork(room.filter((item) => item.printer?.id === id)) })),
        ]}
      />
    );
  } else if (types.length) {
    if (type !== "all") shown = room.filter((item) => item.type?.code === type);
    filter = (
      <Segments
        label="Tipo"
        value={type}
        onChange={setType}
        options={[
          { value: "all", label: "Todo", count: countOpenWork(room) },
          ...types.map(({ code, shortLabel }) => ({ value: code, label: shortLabel, icon: code, count: countOpenWork(room.filter((item) => item.type?.code === code)) })),
        ]}
      />
    );
  }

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
  const board = { thumbnails, busy: saving, loading, error, onRetry: refresh, onAction: handleAction };
  const dialogOrder = dialog?.item.order.order;

  return (
    <div className="pd-root">
      <BoardPage covered={isPageOpen} header={{ ...listHeader, notifications: !isPageOpen && bell }}>
        {view === VIEW.PROFILE && <div className="ob-root"><ProductionProfileModule authUser={user} fallbackProfile={profile} /></div>}
        {view === VIEW.SHARE && <ShareBoard {...board} work={work} printers={printers} />}
        {view === VIEW.WORK && <WorkBoard {...board} work={shown} filter={filter} showPrinter={printer === ALL_PRINTERS} movedId={movedId} />}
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
              busy={saving}
              review={reviews.pendingByOrder[openPage.id] || null}
              onAcknowledgeReview={() => reviews.acknowledgeOrder(openPage.id)}
              acknowledging={reviews.acknowledgingOrderId === openPage.id}
              reviewError={reviews.acknowledgeError}
            />
          ) : <OrderPageLoading />}
        </BoardPage>
      )}
      <AssignModal
        open={dialog?.key === "deliver"}
        order={dialogOrder}
        role="delivery"
        filterActive
        defaultUserId={dialogOrder?.delivery_id || ""}
        lockedDeliveryId={returns?.[dialogOrder?.id]?.returning_delivery_id || ""}
        description="Era lo último de la orden: al marcarlo listo, pasa a Entrega."
        loading={saving}
        onClose={closeDialog}
        onConfirm={deliver}
      />
      {dialog?.key === "transfer" && <TransferWindow item={dialog.item} busy={saving} onConfirm={transfer} onClose={closeDialog} />}
      {/* A window hides the confirmation of the step before, not what went wrong in it. */}
      <BoardToast toast={dialog && toast?.type !== "error" ? null : toast} aside={isPageOpen} />
    </div>
  );
}
