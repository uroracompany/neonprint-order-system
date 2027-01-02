// The work of Producción, file by file (ADR 0010): its step, its order in the queue and what can be done with it. The database
// decides who may do it.
import { PRODUCTION_FILE_STATUS, ORDER_STATUS, getPrintType, getPrintTypes, getProductionAreaLabel, normalizeOrderStatus } from "./constants";
import { getDeliveryDateKey, getMinimumDeliveryDate, getStartOfToday } from "./deliveryDate";
import { getFirstName, presentOrder } from "./orderPresentation";
import { formatMoment } from "./orderStage";
import { getNow } from "./serverTime";

export const STEP = { SHARE: "share", TODO: "todo", MACHINE: "machine", FINISH: "finish", DONE: "done" };

// The three lanes of the board. `action`: the one button of the file, that takes it to the next one; `short`: the same on its card.
export const LANES = [
  { key: STEP.TODO, label: "Por hacer", action: "Empezar", short: "Empezar", empty: { icon: "box", title: "Nada por hacer", hint: "Lo nuevo entra aquí en verde" } },
  { key: STEP.MACHINE, label: "En máquina", action: "Pasar a terminación", short: "A terminación", empty: { icon: "print", title: "Ninguna máquina ocupada", hint: "Pulsa Empezar en un trabajo" } },
  { key: STEP.FINISH, label: "Terminación", action: "Marcar listo", short: "Listo", empty: { icon: "check", title: "Nada en terminación", hint: "Llega al salir de la máquina" } },
];
const LABELS = { [STEP.SHARE]: "Por repartir", [STEP.DONE]: "Listo", ...Object.fromEntries(LANES.map((lane) => [lane.key, lane.label])) };
export const getStepLabel = (step) => LABELS[step];
export const getStepAction = (step, { short = false } = {}) => LANES.find((lane) => lane.key === step)?.[short ? "short" : "action"] || "";

const { IN_TERMINATION, COMPLETED } = PRODUCTION_FILE_STATUS;

// Given to a person who does not lead the area, it does not wait for a printer (ADR 0010).
const isGiven = (file, leaderId) => !file.printer_id && Boolean(file.assigned_to) && file.assigned_to !== leaderId;

// `leaderId`: who leads the area, if somebody does. A file without a printer waits for them.
export function getFileStep(file, { leaderId = null, hasPrinter = Boolean(file.printer_id) } = {}) {
  if (file.status === COMPLETED) return STEP.DONE;
  if (file.status === IN_TERMINATION) return STEP.FINISH;
  if (file.machine_started_at) return STEP.MACHINE;
  return leaderId && !hasPrinter && !isGiven(file, leaderId) ? STEP.SHARE : STEP.TODO;
}

export const getFileName = (file) => String(file.public_label || "").trim() || file.filename || "Archivo";

const OPEN = [ORDER_STATUS.IN_PRODUCTION, ORDER_STATUS.IN_TERMINATION];
const isOrderInWork = (order) => OPEN.includes(normalizeOrderStatus(order.status));

const compareText = (a, b) => (a < b ? -1 : Number(a > b));
const NO_DATE = "9999";
const getHold = (item) => (item.problem ? 2 : Number(Boolean(item.stop)));
// 911 first, then express, whose client is waiting, then what is delivered first and what arrived first. What is stopped goes after
// what can be done, and what waits for Diseño goes last.
export const compareWork = (a, b) => getHold(a) - getHold(b)
  || Number(b.order.urgent) - Number(a.order.urgent)
  || Number(b.isExpress) - Number(a.isExpress)
  || compareText(a.due, b.due)
  || compareText(a.file.created_at || "", b.file.created_at || "")
  || compareText(a.id, b.id);

/**
 * The files of these orders as work to do, in their order.
 * - area: { code, leaderId, isRoom, printers }. people: { [id]: name }.
 * - returns: { [orderId]: { returned_files } }, what Entrega sent back. newOrders: Map of the id of an order to when it arrived;
 *   changed: Set of the ones that Administración edited.
 */
export function getProductionWork(orders, { area, people = {}, returns = {}, newOrders, changed, now = getNow() }) {
  const work = [];
  const today = getMinimumDeliveryDate(now);
  for (const order of orders) {
    const view = presentOrder(order, { now });
    const files = (order.order_production_files || [])
      .filter((file) => file.production_area_code === area.code && file.design_asset_role !== "reference")
      .sort((a, b) => compareText(a.created_at || "", b.created_at || "") || compareText(a.id, b.id));
    const returned = returns[order.id]?.returned_files || [];
    files.forEach((file, index) => {
      const printer = area.printers.find((item) => item.id === file.printer_id) || null;
      // One whose printer is not in use any more goes back to the leader.
      const step = getFileStep(file, { leaderId: area.leaderId, hasPrinter: Boolean(printer) });
      const isWaiting = step === STEP.TODO || step === STEP.SHARE;
      const reason = step === STEP.DONE ? "" : returned.find((item) => item.production_file_id === file.id)?.reason || "";
      const type = getPrintType(file.print_type);
      work.push({
        id: file.id,
        file,
        order: view,
        name: getFileName(file),
        step,
        place: files.length > 1 ? `${index + 1} de ${files.length}` : "",
        due: getDeliveryDateKey(order.delivery_date) || NO_DATE,
        isToday: getDeliveryDateKey(order.delivery_date) === today,
        isExpress: Boolean(order.express),
        type,
        printer,
        // Outside a room each type has its own.
        machine: printer || (!area.isRoom && type ? { id: type.code, name: type.label } : null),
        // Outside a room everything on the board is of who is looking.
        by: area.isRoom && (!isWaiting || isGiven(file, area.leaderId)) ? getFirstName(people[file.assigned_to]) : "",
        materials: (file.material_names || []).join(", "),
        returned: reason,
        // What somebody said that is wrong, while Diseño does not answer; then, what Diseño did about it.
        problem: file.problem || "",
        answer: file.problem_answer || "",
        // Why it waits where it is, and since when (ADR 0019).
        stop: file.stop_reason ? { reason: file.stop_reason, since: formatMoment(file.stopped_at, now) } : null,
        isNew: isWaiting && !reason && Boolean(newOrders?.has(order.id)),
        arrivedAt: newOrders?.get(order.id) || null,
        isChanged: step !== STEP.DONE && Boolean(changed?.has(order.id)),
        isBlocked: order.operational_status === "blocked",
        isOpen: isOrderInWork(order),
      });
    });
  }
  return work.sort(compareWork);
}

/** "106B1F9B Colmado La Esquina - Banner 3x2.jpg": whose it is and what it is, for a folder with many downloads. */
export function getDownloadName({ order, name, file }) {
  const extension = /\.[a-z0-9]{1,5}$/i.exec(file.filename || "")?.[0] || "";
  const work = extension && name.toLowerCase().endsWith(extension.toLowerCase()) ? name.slice(0, -extension.length) : name;
  return `${order.code.replace("#", "")} ${order.client} - ${work}`.replace(/[\\/:*?"<>|\s]+/g, " ").trim() + extension;
}

export const canStopWork = (item) => item.isOpen && !item.isBlocked && !item.problem && !item.stop && LANES.some((lane) => lane.key === item.step);

/** The other files of its machine that wait or are being made. */
export const getMachineWork = (work, { id, machine }) => (
  machine ? work.filter((item) => item.id !== id && item.machine?.id === machine.id && [STEP.TODO, STEP.MACHINE].includes(item.step)) : []
);

export const isTypeMissing = (item) => !item.type && getPrintTypes(item.file.production_area_code).length > 0;

// Without accents, and a phone without its hyphens.
const plain = (text) => String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/(\d)-(?=\d)/g, "$1").toLowerCase();
export function matchesWork(item, search) {
  const words = plain(search).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = plain(`${item.name} ${item.file.filename} ${item.order.code} ${item.order.client} ${item.order.order.client_contact || ""}`);
  return words.every((word) => text.includes(word));
}

// What was finished today or, while something is searched, all that matches.
export function getDoneWork(work, search) {
  const today = getStartOfToday();
  return work
    .filter((item) => item.step === STEP.DONE && (plain(search).trim() || new Date(item.file.completed_at || item.file.updated_at) >= today))
    .sort((a, b) => compareText(b.file.completed_at || "", a.file.completed_at || ""));
}

export const countOpenWork = (work) => work.filter((item) => LANES.some((lane) => lane.key === item.step)).length;

/** The printers of an area, in the order of its types. */
export const getAreaPrinters = (printers, areaCode) => getPrintTypes(areaCode).flatMap((type) => printers.filter((printer) => printer.print_type === type.code));

/** An area as getProductionWork needs it. `row`: the one of the database. With a leader it is a room, that chooses the printers. */
export const toWorkArea = ({ code, label, leader_id: leaderId = null }, printers) => ({
  code,
  label,
  leaderId,
  isRoom: Boolean(leaderId),
  printers: getAreaPrinters(printers.filter((printer) => printer.is_active), code),
});

/** The files of each printer, and in `none` the ones that still have none. Without a leader who chooses it, a file is of the only printer of its type. */
export function groupPrinterWork(files, printers) {
  const active = printers.filter((printer) => printer.is_active);
  const getPrinterId = (file) => {
    if (file.printer_id) return file.printer_id;
    const able = active.filter((printer) => printer.print_type === file.print_type);
    return able.length === 1 ? able[0].id : null;
  };
  const groups = { ...Object.fromEntries(printers.map(({ id }) => [id, []])), none: [] };
  files.forEach((file) => (groups[getPrinterId(file)] || groups.none).push(file));
  return groups;
}

export const countStopped = (count) => `${count} ${count === 1 ? "parado" : "parados"}`;

// What each printer is doing, what waits for it and which of them are stopped.
export const getPrinterQueues = (work, printers) => printers.map((printer) => {
  const own = work.filter((item) => item.file.printer_id === printer.id);
  return { printer, machine: own.filter((item) => item.step === STEP.MACHINE), waiting: own.filter((item) => item.step === STEP.TODO), stopped: own.filter((item) => item.file.stop_reason) };
});

export function describeQueue({ machine, waiting, stopped = [] }) {
  if (stopped.length) return countStopped(stopped.length);
  if (waiting.length) return `${waiting.length} en espera`;
  return machine.length ? "Sin espera" : "Libre";
}

// The printers that can make this file, with the one that has less to do marked, if there is only one and nothing of it is stopped.
// Without a type all of them can.
export function getPrinterOptions(queues, typeCode) {
  const able = typeCode ? queues.filter(({ printer }) => printer.print_type === typeCode) : queues;
  const load = ({ machine, waiting }) => machine.length + waiting.length;
  const running = able.filter((queue) => !queue.stopped.length);
  const least = Math.min(...running.map(load));
  const free = running.filter((queue) => load(queue) === least);
  return able.map((queue) => ({ ...queue, isBest: Boolean(typeCode) && able.length > 1 && free.length === 1 && queue === free[0] }));
}

// Area and type together, for the files of the other areas: "DTF UV", "Ploteo Roland".
export function describeWorkPlace({ production_area_code: code, production_area_label: label, print_type: typeCode }) {
  const area = label || getProductionAreaLabel(code);
  const type = getPrintType(typeCode);
  if (!type) return area;
  return type.label.startsWith(area) ? type.label : `${area} ${type.label}`;
}
