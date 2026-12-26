// The switch "Trabajar con facturas" (ADR 0009): how the orders reach Caja. It changes at once for everybody, without
// publishing a new version. `enabled`: how it is now; `onChanged()`: it was changed.
import { useCallback, useEffect, useState } from "react";
import { getInvoiceError, readLastFlowChange, setInvoiceFlow } from "../../services/invoicesService";
import { formatMoment } from "../../utils/orderStage";
import BoardNote from "../workbench/BoardNote";
import ConfirmWindow from "../workbench/ConfirmWindow";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";

const NOW = {
  true: "Diseño y Ventas le hacen una factura a cada orden, y Caja cobra esa factura.",
  false: "Las órdenes van a Caja sin factura.",
};
const QUESTIONS = {
  true: {
    title: "¿Trabajar con facturas?",
    hint: "Desde ahora, cada orden llega a Caja con su factura. Las que ya están en Caja terminan como hasta hoy. Puedes apagarlo cuando quieras.",
    confirmLabel: "Encender",
    busyLabel: "Encendiendo…",
  },
  false: {
    title: "¿Volver a trabajar sin facturas?",
    hint: "Las órdenes vuelven a llegar a Caja sin factura. Las facturas que ya están en Caja se terminan de cobrar allí. No se borra nada.",
    confirmLabel: "Apagar",
    busyLabel: "Apagando…",
  },
};

export default function InvoiceFlowCard({ enabled, onChanged, onMessage }) {
  const [last, setLast] = useState(null);
  const [isAsking, setIsAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const readLast = useCallback(async () => {
    const { data } = await readLastFlowChange();
    setLast(data);
  }, []);
  // Someone else may change it too.
  useEffect(() => { void readLast(); }, [enabled, readLast]);

  const change = async () => {
    setBusy(true);
    const { error } = await setInvoiceFlow(!enabled);
    if (error) setProblem(getInvoiceError(error, "No se pudo cambiar la forma de trabajar.", "invoice-flow"));
    else {
      await onChanged();
      setIsAsking(false);
      onMessage(enabled ? "Las órdenes vuelven a ir a Caja sin factura." : "Desde ahora se trabaja con facturas.");
    }
    setBusy(false);
  };

  return (
    <>
      <OrderPageCard title="Trabajar con facturas" className="iv-flow" aside={<span className={`op-tag is-${enabled ? "paid" : "draft"}`}>{enabled ? "Encendido" : "Apagado"}</span>}>
        <div className="op-foot-row">
          <p>
            {NOW[enabled]}
            {last && <small>{`${last.enabled ? "Lo encendió" : "Lo apagó"} ${last.person?.name || "Administración"} ${formatMoment(last.changed_at)}`}</small>}
          </p>
          <button type="button" className={`op-button op-foot${enabled ? "" : " is-main"}`} onClick={() => { setProblem(""); setIsAsking(true); }}>{enabled ? "Apagar" : "Encender"}</button>
        </div>
      </OrderPageCard>
      {isAsking && (
        <ConfirmWindow {...QUESTIONS[!enabled]} busy={busy} onConfirm={change} onClose={() => setIsAsking(false)}>
          {problem && <BoardNote>{problem}</BoardNote>}
        </ConfirmWindow>
      )}
    </>
  );
}
