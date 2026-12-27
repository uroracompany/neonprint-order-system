import { useRef, useState } from "react";
import { assignPrinter, isLastFile, reportFileProblem, setFileStatus, setFileType, startFile } from "../services/productionService";
import { PRODUCTION_FILE_STATUS } from "../utils/constants";
import { openOrderAssetUrl } from "../utils/fileAccess";
import { getOrderActionError } from "../utils/orderStale";
import { STEP, getDownloadName } from "../utils/productionWork";

const { IN_PRODUCTION, IN_TERMINATION, COMPLETED } = PRODUCTION_FILE_STATUS;
const CONTEXT = "production-file";

// The files that something is being done with: a Set of ids. `start(id)` answers false if it already was.
function useBusyFiles() {
  const [ids, setIds] = useState(() => new Set());
  const ref = useRef(ids);
  const change = (id, isBusy) => {
    const next = new Set(ref.current);
    if (isBusy) next.add(id);
    else next.delete(id);
    ref.current = next;
    setIds(next);
  };
  const start = (id) => {
    if (ref.current.has(id)) return false;
    change(id, true);
    return true;
  };
  return { ids, start, end: (id) => change(id, false) };
}

/**
 * The steps of the files of Producción (getProductionWork), for whoever makes them and for Administración. Each one says it was
 * done and offers the way back.
 * - returns: what Entrega sent back, by order; null while it could not be read. onMessage: showToast. onForward(item): it left its step.
 * - refresh(): reads the work again. patchFile(row): shows what a step just answered; without it, the step waits for `refresh`.
 * Answers { actions, run, saving, downloading, movedId, delivering, deliver, stopDelivering, reporting, report, stopReporting }:
 * `actions` by the key of the button;
 * `saving` and `downloading`: Sets of ids, because a file that waits must not stop the others; `delivering`: the last file of its
 * order, while who receives it in Entrega is chosen (LastFileWindow); `reporting`: the one whose problem is being written (ProblemWindow).
 */
export function useFileSteps({ returns, refresh, patchFile, onMessage, onForward }) {
  const saving = useBusyFiles();
  const downloading = useBusyFiles();
  const [movedId, setMovedId] = useState(null);
  const [delivering, setDelivering] = useState(null);
  const [reporting, setReporting] = useState(null);

  // Runs one step of a file. `done`: what is said when it goes well, if anything; `undo`: how to go back, offered beside it.
  const run = async (item, request, { done, failure, undo = null }) => {
    if (!saving.start(item.id)) return false;
    const { data, error } = await request();
    const reading = refresh();
    // What failed is said at once.
    if (!patchFile && !error) await reading;
    saving.end(item.id);
    if (error) {
      onMessage(String(error.message).includes("FILE_STALE")
        ? `Alguien cambió ${item.name} antes que tú. Ya tienes la versión nueva: inténtalo otra vez.`
        : `${item.name}. ${getOrderActionError(error, failure, CONTEXT)}`, "error");
      return false;
    }
    if (data?.id === item.id) patchFile?.(data);
    setMovedId(item.id);
    if (done) onMessage(done, "success", undo && { label: "Deshacer", onClick: undo });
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
    if (!saving.start(item.id)) return;
    const { data: isLast, error } = await isLastFile(item.id);
    saving.end(item.id);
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
  // The way back of a step that was pressed by mistake, for when "Deshacer" is gone.
  const stepBack = (item) => (item.step === STEP.MACHINE
    ? run(item, () => startFile(item.id, false), { done: `${item.name}: por hacer`, failure: "No se pudo devolver a Por hacer." })
    : run(item, () => setFileStatus(item.id, IN_PRODUCTION), { done: `${item.name}: en máquina`, failure: "No se pudo devolver a En máquina." }));

  const report = async (problem, fileIds) => {
    const saved = await run(reporting, () => reportFileProblem(reporting.id, problem, fileIds), { done: `${reporting.name}: espera a Diseño`, failure: "No se pudo avisar el problema." });
    if (!saved) return;
    onForward?.(reporting);
    setReporting(null);
  };
  const withdraw = (item) => run(item, () => reportFileProblem(item.id, null), { done: `${item.name}: ya se puede hacer`, failure: "No se pudo retirar el aviso." });

  const unassign = (item) => run(item, () => assignPrinter(item.id, null), { done: `${item.name}: por repartir`, failure: "No se pudo cambiar la impresora." });
  // One file or several, to the same printer, which also decides their type.
  const assign = async (items, printer) => {
    const sent = [];
    await Promise.all([items].flat().map(async (item) => {
      if (await run(item, () => assignPrinter(item.id, printer.id), { failure: "No se pudo enviar a la impresora." })) sent.push(item);
    }));
    if (!sent.length) return;
    sent.forEach((item) => onForward?.(item));
    const takeBack = async (item) => {
      const saved = await unassign(item);
      if (saved && item.type && item.type.code !== printer.print_type) await setFileType(item.id, item.type.code).then(refresh);
    };
    onMessage(`${sent.length === 1 ? `${sent[0].name} va` : `${sent.length} archivos van`} para ${printer.name}`, "success", { label: "Deshacer", onClick: () => sent.forEach((item) => void takeBack(item)) });
  };
  const type = async (item, code) => {
    if (item.type?.code === code || !saving.start(item.id)) return;
    const { data, error } = await setFileType(item.id, code);
    saving.end(item.id);
    if (error) onMessage(getOrderActionError(error, "No se pudo cambiar el tipo.", CONTEXT), "error");
    else patchFile?.(data);
    void refresh();
  };
  const download = async (item) => {
    if (!downloading.start(item.id)) return;
    try {
      await openOrderAssetUrl({ url: item.file.url, fileName: getDownloadName(item), download: true });
    } catch (error) {
      onMessage(`${item.name}. ${getOrderActionError(error, "No se pudo descargar el archivo. Inténtalo de nuevo.", CONTEXT)}`, "error");
    } finally {
      downloading.end(item.id);
    }
  };

  return {
    actions: { next, reopen, stepBack, assign, unassign, type, download, withdraw, problem: setReporting },
    run,
    saving: saving.ids,
    downloading: downloading.ids,
    movedId,
    delivering,
    deliver,
    stopDelivering: () => setDelivering(null),
    reporting,
    report,
    stopReporting: () => setReporting(null),
  };
}
