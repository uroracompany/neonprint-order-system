// A switch of Administración that changes how everybody works, at once and without publishing a new version.
// - title. now, questions, done: by how it is or how it would be: what happens now, what ConfirmWindow asks, what is said after.
// - enabled: how it is. save(enabled), readLast(): of invoicesService. onChanged(): it was changed.
import { useCallback, useEffect, useState } from "react";
import { getInvoiceError } from "../../services/invoicesService";
import { formatMoment } from "../../utils/orderStage";
import BoardNote from "../workbench/BoardNote";
import ConfirmWindow from "../workbench/ConfirmWindow";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";

export default function FlowSwitchCard({ title, now, questions, done, enabled, save, readLast, onChanged, onMessage }) {
  const [last, setLast] = useState(null);
  const [isAsking, setIsAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const refreshLast = useCallback(async () => {
    const { data } = await readLast();
    setLast(data);
  }, [readLast]);
  // Someone else may change it too.
  useEffect(() => { void refreshLast(); }, [enabled, refreshLast]);

  const change = async () => {
    setBusy(true);
    const { error } = await save(!enabled);
    if (error) setProblem(getInvoiceError(error, "No se pudo cambiar la forma de trabajar.", "flow-switch"));
    else {
      await onChanged();
      setIsAsking(false);
      onMessage(done[!enabled]);
    }
    setBusy(false);
  };

  return (
    <>
      <OrderPageCard title={title} className="iv-flow" aside={<span className={`op-tag is-${enabled ? "paid" : "draft"}`}>{enabled ? "Encendido" : "Apagado"}</span>}>
        <div className="op-foot-row">
          <p>
            {now[enabled]}
            {last && <small>{`${last.enabled ? "Lo encendió" : "Lo apagó"} ${last.person?.name || "Administración"} ${formatMoment(last.changed_at)}`}</small>}
          </p>
          <button type="button" className={`op-button op-foot${enabled ? "" : " is-main"}`} onClick={() => { setProblem(""); setIsAsking(true); }}>{enabled ? "Apagar" : "Encender"}</button>
        </div>
      </OrderPageCard>
      {isAsking && (
        <ConfirmWindow {...questions[!enabled]} busy={busy} onConfirm={change} onClose={() => setIsAsking(false)}>
          {problem && <BoardNote>{problem}</BoardNote>}
        </ConfirmWindow>
      )}
    </>
  );
}
