import { useState } from "react";
import { assignPrinter, isLastFile, setFileStatus, setFileType, startFile } from "../services/productionService";
import { PRODUCTION_FILE_STATUS } from "../utils/constants";
import { openOrderAssetUrl } from "../utils/fileAccess";
import { getOrderActionError } from "../utils/orderStale";
import { STEP } from "../utils/productionWork";

const { IN_PRODUCTION, IN_TERMINATION, COMPLETED } = PRODUCTION_FILE_STATUS;
const CONTEXT = "production-file";

/**
 * The steps of the files of Producción (getProductionWork), for whoever makes them and for Administración. Each one says it was
 * done and offers the way back.
 * - returns: what Entrega sent back, by order; null while it could not be read. onMessage: showToast. onForward(item): it left its step.
 * - refresh(): reads the work again. patchFile(row): shows what a step just answered; without it, the step waits for `refresh`.
 * Answers { actions, run, saving, movedId, delivering, deliver, stopDelivering }: `actions` by the key of the button; `delivering`: the
 * last file of its order, while who receives it in Entrega is chosen (LastFileWindow).
 */
export function useFileSteps({ returns, refresh, patchFile, onMessage, onForward }) {
  const [saving, setSaving] = useState(false);
  const [movedId, setMovedId] = useState(null);
  const [delivering, setDelivering] = useState(null);

  // Runs one step of a file. `undo`: how to go back, offered beside the confirmation.
  const run = async (item, request, { done, failure, undo = null }) => {
    if (saving) return false;
    setSaving(true);
    const { data, error } = await request();
    const reading = refresh();
    if (!patchFile) await reading;
    setSaving(false);
    if (error) {
      onMessage(String(error.message).includes("FILE_STALE")
        ? "Alguien cambió este archivo antes que tú. Ya tienes la versión nueva: inténtalo otra vez."
        : getOrderActionError(error, failure, CONTEXT), "error");
      return false;
    }
    if (data?.id === item.id) patchFile?.(data);
    setMovedId(item.id);
    onMessage(done, "success", undo && { label: "Deshacer", onClick: undo });
    return true;
  };

  const start = async (item) => {
    const saved = await run(item, () => startFile(item.id), {
      done: `${item.name}: en máquina`,
      failure: "No se pudo empezar el trabajo.",
      undo: () => run(item, () => startFile(item.id, false), { done: `${item.name}: por hacer`, failure: "No se pudo deshacer." }),
    });
    if (saved) onForward?.(item);
  };
  const moveTo = (item, status, done, undoStatus) => run(item, () => setFileStatus(item.id, status), {
    done,
    failure: "No se pudo cambiar el paso del archivo.",
    undo: undoStatus && (() => run(item, () => setFileStatus(item.id, undoStatus), { done: `${item.name}: regresó`, failure: "No se pudo deshacer." })),
  });
  // The last file of the order sends it to Entrega: who takes it is asked first. What Entrega returned goes back to who had it.
  const finish = async (item) => {
    if (saving) return;
    setSaving(true);
    const { data: isLast, error } = await isLastFile(item.id);
    setSaving(false);
    if (error) {
      onMessage(getOrderActionError(error, "No se pudo revisar si es el último archivo.", CONTEXT), "error");
      return;
    }
    if (isLast && !returns) {
      onMessage("No se pudo revisar si Entrega la había devuelto. Inténtalo de nuevo.", "error");
      void refresh();
    } else if (isLast) setDelivering(item);
    else void moveTo(item, COMPLETED, `${item.name}: listo`, IN_TERMINATION);
  };
  const deliver = async (deliveryId) => {
    const saved = await run(delivering, () => setFileStatus(delivering.id, COMPLETED, deliveryId), {
      done: `La orden ${delivering.order.code} pasó a Entrega`,
      failure: "No se pudo enviar la orden a Entrega.",
    });
    if (saved) setDelivering(null);
  };
  const next = (item) => {
    if (item.step === STEP.TODO) void start(item);
    else if (item.step === STEP.MACHINE) void moveTo(item, IN_TERMINATION, `${item.name}: en terminación`, IN_PRODUCTION);
    else void finish(item);
  };
  const reopen = (item) => moveTo(item, IN_TERMINATION, `${item.name}: en terminación`);

  const unassign = (item) => run(item, () => assignPrinter(item.id, null), { done: `${item.name}: por repartir`, failure: "No se pudo cambiar la impresora." });
  const assign = async (item, printer) => {
    const saved = await run(item, () => assignPrinter(item.id, printer.id), {
      done: `${item.name} va para ${printer.name}`,
      failure: "No se pudo enviar a la impresora.",
      undo: () => unassign(item),
    });
    if (saved) onForward?.(item);
  };
  const type = async (item, code) => {
    if (saving || item.type?.code === code) return;
    setSaving(true);
    const { data, error } = await setFileType(item.id, code);
    setSaving(false);
    if (error) onMessage(getOrderActionError(error, "No se pudo cambiar el tipo.", CONTEXT), "error");
    else patchFile?.(data);
    void refresh();
  };
  const download = async (item) => {
    try {
      await openOrderAssetUrl({ url: item.file.url, fileName: item.file.filename, download: true });
    } catch (error) {
      onMessage(getOrderActionError(error, "No se pudo descargar el archivo. Inténtalo de nuevo.", CONTEXT), "error");
    }
  };

  return { actions: { next, reopen, assign, unassign, type, download }, run, saving, movedId, delivering, deliver, stopDelivering: () => setDelivering(null) };
}
