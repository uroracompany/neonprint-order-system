// An order that Administración works with the role of the stage it is in, whoever has it, or with one that it already went
// through (ADR 0015). Each role is the page of its section, mounted as whoever has the order. Mount it with the order's id as key.
// - view: presentAdminOrder. hats: getHats. invoice: the one of the order, or null; invoicesOn: new orders go to Caja with one.
// - can: getPossibleActions. header, bell: of BoardPage.
// - run({ request, done, failure }): runs one step and answers whether it was saved. onManage(action): opens a window of the page.
// - onRefresh(id): reads the order again; answers with it. onChanged(): the invoices changed.
import { useState } from "react";
import { useExpressOrders } from "../../hooks/useExpressOrders";
import { runOrderCommand } from "../../services/adminOrdersService";
import { deliverOrder, returnToProduction, undoDelivery } from "../../services/deliveryService";
import { authorizeProduction, savePayment } from "../../services/quoteOrdersService";
import { canCorrectInvoice, describeHolder, getClientLock, getCorrection, getDesignRights } from "../../utils/adminHats";
import { AUTOMATIC_REASONS } from "../../utils/adminOrderActions";
import { getAdminHolders } from "../../utils/adminOrderView";
import { canWriteInvoice, getRulingInvoice } from "../../utils/invoiceRules";
import { getOrderActionError } from "../../utils/orderStale";
import { getHolderIds } from "../../utils/semiAdminOrderRules";
import DeliveryOrderPage from "../delivery/DeliveryOrderPage";
import DeliveryWindows from "../delivery/DeliveryWindows";
import DesignerOrderPage from "../designer/DesignerOrderPage";
import OrderInvoice from "../invoices/OrderInvoice";
import QuoteOrderPage from "../quote/QuoteOrderPage";
import SellerOrderPage from "../seller/SellerOrderPage";
import CollectOrderInvoice from "../semi-admin/CollectOrderInvoice";
import HoldersCard from "../semi-admin/HoldersCard";
import BoardPage from "../workbench/orderboard/BoardPage";
import HatBar from "./HatBar";
import HatWindows from "./HatWindows";
import ProductionHat from "./ProductionHat";

const LACKS_DESIGNER = {
  summary: { eyebrow: "Nadie la tiene en Diseño", title: "Elige quién la diseña", detail: "" },
  checks: [],
  primary: { key: "set_designer_assignee", label: "Elegir diseñador" },
};

export default function HatOrder({ view, hats, names, user, invoice, invoicesOn, can, clientFields, header, bell, busy, run, onManage, onAction, onSaveChanges, onBack, onRefresh, onChanged, onMessage }) {
  const { order } = view;
  const { now, roles, isOver } = hats;
  // The role that was chosen, until the order moves.
  const place = `${order.status}/${now}`;
  const [chosen, setChosen] = useState({ role: now, place });
  const role = chosen.place === place ? chosen.role : now;
  const isBack = role !== now;
  const [windowKey, setWindow] = useState(null);
  // The invoice is open over the page of its role until the order moves: once sent, Caja collects it.
  const [invoiceAt, setInvoiceAt] = useState(null);
  const isInvoiceOpen = invoiceAt === `${place}/${role}`;
  const closeWindow = () => setWindow(null);
  const changeRole = (next) => setChosen({ role: next, place });

  // First the invoice, because the stage of the order decides which page shows it.
  const refresh = async () => {
    await onChanged();
    return Boolean(await onRefresh(order.id));
  };
  const express = useExpressOrders({ onChanged: refresh, onMessage });
  const step = async (request, words) => {
    if (await run({ order, request, ...words })) closeWindow();
  };
  const command = (action, payload, words, reason = AUTOMATIC_REASONS.step) => step(() => runOrderCommand(order, action, { payload, reason }), words);
  const saveChanges = async (current, changes) => {
    await onSaveChanges(current, changes);
    closeWindow();
  };
  // Answers what usePaymentForm asks for.
  const savePaid = async (current, draft) => {
    const { error, order: left } = await savePayment(current, draft);
    const fresh = await onRefresh(current.id) || left || current;
    if (error) return { ok: false, problem: getOrderActionError(error, "No se pudo guardar el pago.", "hat-order"), order: fresh };
    onMessage("Pago guardado");
    return { ok: true, order: fresh };
  };

  // Runs the button pressed in the page of any role: its presenter names the actions.
  const handleAction = (action) => {
    const { key } = action;
    if (key === "hat_now") changeRole(now);
    else if (key === "collect") changeRole("quote");
    else if (key === "invoice") setInvoiceAt(`${place}/${role}`);
    else if (key === "authorize") void step(() => authorizeProduction(order), { done: "Orden autorizada", failure: "No se pudo autorizar la orden." });
    else if (key === "link_client") setWindow("edit");
    else if (key === "set_designer_assignee") onManage(action);
    else if (key === "copy_link") onAction(action, order);
    else setWindow(key);
  };

  const holderId = getHolderIds(order)[role];
  const bar = <HatBar roles={roles} now={now} value={role} holder={isOver ? "Ya se entregó" : describeHolder(order, role, { names, userId: user.id })} isOver={isOver} onChange={changeRole} onManage={() => onManage({ key: "manage" })} />;
  const people = <HoldersCard holders={getAdminHolders(view, names, can, { userId: user.id, now: isOver ? null : now })} myName={user.name} busy={busy} onAction={onManage} />;
  // Another page starts at its top.
  const draw = (content, key = "") => <BoardPage key={`${role}/${key}`} header={{ ...header, notifications: bell }}>{bar}{content}</BoardPage>;
  const changes = isBack ? getCorrection(role, hats, order) : null;
  const page = { order, busy, people, onBack, onAction: handleAction };
  const invoicePage = { order, invoice, onMessage, onSaved: refresh };

  const drawRole = () => {
    if (isInvoiceOpen) {
      const canWrite = canCorrectInvoice(order, invoice) || canWriteInvoice(order, invoice, { enabled: invoicesOn, actorId: holderId });
      return draw(<OrderInvoice {...invoicePage} canWrite={canWrite} actorId={user.id} share isAdmin onBack={() => setInvoiceAt(null)} />, "invoice");
    }
    if (role === "sales") {
      return draw(<SellerOrderPage {...page} actor={{ actorId: holderId }} invoice={invoice} invoicesOn={invoicesOn} canCorrectInvoice={canCorrectInvoice(order, invoice)} changes={changes || { menu: [] }} onRetry={() => onRefresh(order.id)} />);
    }
    if (role === "design") {
      return draw(
        <DesignerOrderPage
          {...page}
          actorId={holderId}
          onRefresh={onRefresh}
          onMessage={onMessage}
          invoice={invoice}
          invoicesOn={invoicesOn}
          fileUpload={express.uploads[order.id]}
          canArchive={false}
          attendsClient
          adminRights={getDesignRights(order, invoice)}
          changes={changes || (holderId ? null : LACKS_DESIGNER)}
        />,
      );
    }
    if (role === "quote" && getRulingInvoice(invoice)) {
      return <CollectOrderInvoice {...invoicePage} names={names} userId={user.id} header={header} bell={bell} canCredit canCorrect backLabel="Regresar a las órdenes" bar={bar} people={people} onReturned={closeWindow} onClose={onBack} />;
    }
    if (role === "quote") return draw(<QuoteOrderPage {...page} actorId={holderId} names={names} onSavePayment={savePaid} />);
    if (role === "production") {
      return (
        <ProductionHat
          view={view}
          names={names}
          people={people}
          primary={changes?.primary}
          draw={draw}
          onPlace={() => changeRole("design")}
          onPrimary={handleAction}
          onRefresh={() => onRefresh(order.id)}
          onMessage={onMessage}
          onBack={onBack}
        />
      );
    }
    return draw(<DeliveryOrderPage {...page} names={names} />);
  };

  return (
    <>
      {drawRole()}
      {role === "delivery" ? (
        <DeliveryWindows
          action={windowKey}
          order={order}
          busy={busy}
          onClose={closeWindow}
          onDeliver={(draft) => step(() => deliverOrder(order, draft), { done: "Orden entregada", failure: "No se pudo registrar la entrega." })}
          onReturn={(fileIds, reason) => step(() => returnToProduction(order, fileIds, reason), { done: "Producción ya recibió la corrección", failure: "No se pudo devolver a Producción." })}
          onUndo={() => step(() => undoDelivery(order), { done: "La orden volvió a Para entregar", failure: "No se pudo deshacer la entrega." })}
        />
      ) : (
        <HatWindows
          action={windowKey}
          order={order}
          userId={user.id}
          busy={busy}
          clientFields={clientFields}
          clientLock={isOver ? "" : getClientLock(invoice)}
          onClose={closeWindow}
          command={command}
          onSaveChanges={saveChanges}
          onUploadFiles={(files) => {
            closeWindow();
            void express.upload(order.id, files);
          }}
        />
      )}
    </>
  );
}
