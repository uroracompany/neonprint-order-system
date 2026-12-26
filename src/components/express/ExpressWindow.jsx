// "Factura express" of Diseño (ADR 0013): the order and its invoice in one window, for a client that wants something simple. First
// the client, as in a new order; then one product, or two of any department, and where it is paid. It goes to Caja and, once it
// is paid and has its files, to Producción by itself.
// - onCreate(orderId, draft) answers { problem }, and the page closes the window. onFull(draft): it goes on as a normal order.
import { useEffect, useRef, useState } from "react";
import { useProductionTeam } from "../../hooks/useProductionTeam";
import { MAX_EXPRESS_PRODUCTS, checkExpressDraft, getExpressPeople, getProductProblem, newExpressDraft, newExpressProduct } from "../../utils/expressRules";
import { isPaidRemotely } from "../../utils/invoiceRules";
import { LOCATION_OPTIONS } from "../../utils/invoiceView";
import { formatMoney } from "../../utils/money";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import ChoiceField from "../workbench/ChoiceField";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import ClientPicker from "../workbench/orderforms/ClientPicker";
import ExpressProduct from "./ExpressProduct";
import PickedFile from "./PickedFile";
import "../invoices/invoices.css";
import "./express.css";

export default function ExpressWindow({ userId, clients, clientsLoading = false, recentClientIds, onClientSearch, onClientSaved, onClose, onCreate, onFull }) {
  const { team, reload } = useProductionTeam();
  const productsRef = useRef(null);
  // The same one while nothing changes, so that trying again does not make another order.
  const orderIdRef = useRef(null);
  const [draft, setDraft] = useState(newExpressDraft);
  const [openKey, setOpenKey] = useState(() => draft.products[0].key);
  const [hasClientDraft, setHasClientDraft] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const { client, products } = draft;
  const hasClient = Boolean(client);
  const isPair = products.length > 1;
  const check = checkExpressDraft(draft, team);
  const problem = check.problem || (team.status === "ready" ? "" : "Cargando los departamentos…");

  // The next thing to write is always the name of the open product.
  useEffect(() => {
    if (hasClient) productsRef.current?.querySelector(".ex-product input")?.focus({ preventScroll: true });
  }, [hasClient, openKey]);

  const change = (patch) => {
    orderIdRef.current = null;
    setError("");
    setDraft((current) => ({ ...current, ...patch }));
  };
  const changeProduct = (key, patch) => change({ products: products.map((product) => (product.key === key ? { ...product, ...patch } : product)) });
  const add = () => {
    const product = newExpressProduct();
    change({ products: [...products, product] });
    setOpenKey(product.key);
  };
  const remove = (key) => {
    const left = products.filter((product) => product.key !== key);
    change({ products: left });
    setOpenKey(left[0].key);
  };
  const send = async () => {
    if (saving || problem) return;
    setSaving(true);
    orderIdRef.current ||= crypto.randomUUID();
    const answer = await onCreate(orderIdRef.current, draft);
    if (!answer.problem) return;
    setError(answer.problem);
    setSaving(false);
  };

  const footer = hasClient && (
    <div className="ex-foot">
      <p><small>Total</small><strong>{formatMoney(check.total)}</strong></p>
      <span role="status">{problem || (products.every(({ file }) => file) ? "Al pagarla, pasa sola a Producción" : "Puedes subir el archivo después")}</span>
      <button type="button" className="bw-button" disabled={Boolean(problem) || saving} onClick={send}>{saving ? "Enviando…" : "Enviar a Caja"}</button>
    </div>
  );
  return (
    <BoardWindow wide={hasClient} title="Factura express" stage="design" onClose={onClose} busy={saving} closeOnBackdrop={!hasClient && !hasClientDraft} footer={footer}>
      {error && <BoardNote>{error}</BoardNote>}
      {team.status === "failed" && <BoardNote action={{ label: "Reintentar", onClick: reload }}>No se pudieron cargar los departamentos. Revisa tu conexión.</BoardNote>}
      <div className={hasClient ? "of-columns" : undefined}>
        <div>
          <ClientPicker
            client={client}
            onChange={(next) => change({ client: next })}
            onDraftChange={setHasClientDraft}
            onBusy={setSaving}
            disabled={saving}
            userId={userId}
            clients={clients}
            loading={clientsLoading}
            recentClientIds={recentClientIds}
            onSearch={onClientSearch}
            onClientSaved={onClientSaved}
          />
          {hasClient && (
            <>
              <ChoiceField label="¿Dónde paga el cliente?" value={draft.location} options={LOCATION_OPTIONS} disabled={saving} onChange={(location) => change({ location })} />
              {isPaidRemotely(draft.location) && <PickedFile kind="receipt" label="Foto del comprobante de pago" file={draft.receipt} disabled={saving} onChange={(receipt) => change({ receipt })} />}
              {products.map((product, index) => (
                <PickedFile key={product.key} kind="file" label={isPair ? `Archivo del producto ${index + 1}` : "Archivo para imprimir"} file={product.file} disabled={saving} onChange={(file) => changeProduct(product.key, { file })} />
              ))}
            </>
          )}
        </div>
        {hasClient && (
          <div ref={productsRef}>
            {products.map((product, index) => (
              <ExpressProduct
                key={product.key}
                product={product}
                number={isPair ? index + 1 : 0}
                isOpen={product.key === openKey}
                people={getExpressPeople(product, products, team)}
                problem={getProductProblem(product, products, team)}
                disabled={saving}
                onChange={(patch) => changeProduct(product.key, patch)}
                onOpen={() => setOpenKey(product.key)}
                onRemove={isPair ? () => remove(product.key) : null}
              />
            ))}
            {products.length < MAX_EXPRESS_PRODUCTS
              ? <button type="button" className="op-button is-soft ex-add" disabled={saving} onClick={add}><BoardIcon name="plus" size={16} />Agregar otro producto</button>
              : <p className="ex-more">¿Lleva algo más? <button type="button" className="bw-link" disabled={saving} onClick={() => onFull(draft)}>Hacer una orden normal</button></p>}
          </div>
        )}
      </div>
    </BoardWindow>
  );
}
