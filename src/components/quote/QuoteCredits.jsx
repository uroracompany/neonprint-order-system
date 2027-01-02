// The credits of Control de caja: the list of clients, the page of one of them, its windows and the notices that open by themselves. It is
// always mounted: with the orders in sight only the notices can show.
// - credits: useQuoteCredits. address: useCreditsAddress. orders: the ones that can be opened.
// - balances: { [orderId]: amount } of the invoices with amounts.
// - header: { list, page, bell }, props of BoardHeader for the list and for the page of a client, and its bell.
// - covered: an order is open over it. quiet: something else is being done, so the notices wait.
import { useEffect, useMemo, useRef, useState } from "react";
import { usePendingCreditsAlert } from "../../hooks/usePendingCreditsAlert";
import { getCreditAgeDays } from "../../utils/creditAging";
import { CREDIT_LIST, getDebt } from "../../utils/quoteCreditView";
import DueRemindersWindow from "../credits/DueRemindersWindow";
import PendingCreditsWindow from "../credits/PendingCreditsWindow";
import ReminderWindow from "../credits/ReminderWindow";
import BoardPage from "../workbench/orderboard/BoardPage";
import OrderPageLoading from "../workbench/orderpage/OrderPageLoading";
import CreditClientPage from "./CreditClientPage";
import CreditClients from "./CreditClients";
import CreditInvoiceWindow from "./CreditInvoiceWindow";
import SettleWindow from "./SettleWindow";

const getTarget = (group, items) => ({ client: group.client, items, orderIds: items.map((item) => item.order_id) });

export default function QuoteCredits({ credits, balances, address, userId, orders, header, covered, quiet, onViewOrder, onSettled, onMessage }) {
  const { groups, loading, dueReminders } = credits;
  const [list, setList] = useState(CREDIT_LIST);
  // { key, group | target | invoice, problem }
  const [dialog, setDialog] = useState(null);
  const [saving, setSaving] = useState(false);
  const [attendingId, setAttendingId] = useState(null);

  const closeDialog = () => setDialog(null);
  const { clientId } = address;
  const group = (clientId && groups.find((item) => item.id === clientId)) || null;
  const isMissing = Boolean(clientId) && !group && !loading && !credits.error;
  const isClientOpen = Boolean(clientId) && !isMissing && !credits.error;
  const latestRef = useRef(null);
  useEffect(() => {
    latestRef.current = { address, onMessage };
  });
  useEffect(() => {
    if (!isMissing) return;
    latestRef.current.onMessage("Ese cliente no tiene facturas a crédito.", "error");
    latestRef.current.address.openList();
  }, [isMissing]);

  // The ones of today do not count: whoever gave that credit already knows.
  const owing = useMemo(() => groups
    .map(({ id, client, open }) => ({ id, name: client.name, phone: client.phone, count: open.filter((item) => getCreditAgeDays(item.creditIssuedAt) >= 1).length }))
    .filter((item) => item.count > 0), [groups]);
  const pending = usePendingCreditsAlert(userId, owing.length > 0);
  const canNotify = !quiet && !dialog && !isClientOpen;
  const showsPending = canNotify && pending.isDue && owing.length > 0;

  const settle = async (payment) => {
    const { target } = dialog;
    setSaving(true);
    const answer = await credits.settle(target, payment);
    setSaving(false);
    if (!answer.ok) {
      if (answer.problem) setDialog((current) => current && { ...current, target: answer.target || target, problem: answer.problem });
      return;
    }
    closeDialog();
    onMessage(target.items.length === 1 ? "Factura saldada" : `${target.items.length} facturas saldadas`);
    void onSettled();
  };
  const saveReminder = async (draft) => {
    const isNew = !dialog.group.reminder;
    setSaving(true);
    const answer = await credits.saveReminder(dialog.group, draft);
    setSaving(false);
    if (answer.ok || answer.isStale) {
      closeDialog();
      onMessage(answer.ok ? (isNew ? "Recordatorio creado" : "Recordatorio cambiado") : answer.problem, answer.ok ? "success" : "error");
    } else if (answer.problem) {
      setDialog((current) => current && { ...current, problem: answer.problem });
    }
  };
  const attend = async (reminder) => {
    if (attendingId) return;
    setAttendingId(reminder.id);
    const answer = await credits.attend(reminder);
    setAttendingId(null);
    if (answer.ok) onMessage("Listo, ya no te lo recordamos");
    else if (answer.problem) onMessage(answer.problem, "error");
  };
  const acknowledgePending = async (review) => {
    setSaving(true);
    const saved = await pending.acknowledge();
    setSaving(false);
    if (!saved) onMessage("No se pudo guardar el aviso. Inténtalo de nuevo.", "error");
    else if (review) {
      setList(CREDIT_LIST);
      address.openList();
    }
  };

  const openSettle = (item, items) => setDialog({ key: "settle", target: getTarget(item, items) });
  // Runs the button pressed on a card or a row (utils/quoteCreditView.js names the actions).
  const handleAction = (action, item) => {
    if (action.key === "view") address.openClient(item.id);
    else if (action.key === "settle") openSettle(item, item.settleable.toReversed());
    else setDialog({ key: "remind", group: item });
  };
  const viewInvoice = (invoice) => {
    const order = orders.find((item) => item.id === invoice.item.order_id);
    if (order) onViewOrder(order);
    else setDialog({ key: "invoice", invoice });
  };

  return (
    <>
      {address.isOpen && (
        <BoardPage covered={covered || isClientOpen} header={{ ...header.list, notifications: !covered && !isClientOpen && header.bell }}>
          <CreditClients credits={credits} balances={balances} userId={userId} list={list} onListChange={setList} onAction={handleAction} busy={saving} />
        </BoardPage>
      )}
      {isClientOpen && (
        <BoardPage key={clientId} covered={covered} header={{ ...header.page, notifications: !covered && header.bell }}>
          {group ? (
            <CreditClientPage
              group={group}
              balances={balances}
              ready={credits.ready}
              problem={credits.staleProblem}
              remindersProblem={credits.remindersProblem}
              authors={credits.authors}
              now={credits.now}
              isOwnOrder={(id) => orders.some((order) => order.id === id)}
              busy={saving || attendingId !== null}
              onRetry={() => credits.refresh()}
              onBack={address.closeClient}
              onSettle={openSettle}
              onRemind={(item) => setDialog({ key: "remind", group: item })}
              onAttend={attend}
              onViewInvoice={viewInvoice}
            />
          ) : <OrderPageLoading />}
        </BoardPage>
      )}
      {dialog?.key === "settle" && (
        <SettleWindow key={`settle-${dialog.target.client.id}`} target={dialog.target} debt={getDebt(dialog.target.items, balances)} asksMethod={dialog.target.items.some((item) => item.order_id in balances)} saving={saving} problem={dialog.problem} onClose={closeDialog} onConfirm={settle} />
      )}
      {dialog?.key === "remind" && (
        <ReminderWindow
          key={`remind-${dialog.group.id}`}
          client={dialog.group.client}
          reminder={dialog.group.reminder}
          now={credits.now}
          saving={saving}
          problem={dialog.problem}
          onClose={closeDialog}
          onSave={saveReminder}
        />
      )}
      {dialog?.key === "invoice" && <CreditInvoiceWindow invoice={dialog.invoice} client={group?.client || {}} onClose={closeDialog} />}
      {showsPending && (
        <PendingCreditsWindow
          clients={owing}
          again="Este aviso vuelve dentro de 30 días si todavía quedan facturas por cobrar."
          saving={saving}
          onClose={() => acknowledgePending(false)}
          onReview={() => acknowledgePending(true)}
        />
      )}
      {canNotify && !pending.isDue && dueReminders.length > 0 && (
        <DueRemindersWindow
          reminders={dueReminders}
          savingId={attendingId}
          onClose={() => credits.dismiss(dueReminders)}
          onReview={(reminder) => {
            credits.dismiss([reminder]);
            address.openClient(reminder.client_id);
          }}
          onAttend={attend}
        />
      )}
    </>
  );
}
