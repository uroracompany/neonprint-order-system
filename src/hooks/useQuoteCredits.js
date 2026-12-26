import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listProfileNames } from "../services/profilesService";
import {
  acknowledgeCreditReminder,
  dispatchDueReminders,
  listCreditReminders,
  listCredits,
  saveCreditReminder,
  settleCredits,
} from "../services/quoteCreditsService";
import { zonedDatetimeLocalToUtcMs } from "../utils/creditReminderTime";
import { groupCreditClients, isReminderDue } from "../utils/quoteCreditView";
import { reconcileCreditSettlement } from "../utils/quoteCreditWorkspace";
import { toUserMessage } from "../utils/userFacingError";
import useOrdersRealtimeSync from "./useOrdersRealtimeSync";
import { useServerClock } from "./useServerClock";

const NOTHING = [];
const NOBODY = {};
const EMPTY = { data: NOTHING, loaded: false, error: "" };
const MAX_TIMEOUT_MS = 2_147_483_000;
// Caja tells its other computers about invoices and reminders as changes of orders.
const REALTIME_TABLES = ["orders", "accounts_receivable", "clients", "credit_custom_reminders"];

const say = (error, message) => toUserMessage(error, message, { context: "quote-credits" }).message;

// A list that is read again and again: what is on screen stays if it cannot be read, and an old answer never wins.
function useLatestList(read, enabled, message) {
  const [state, setState] = useState(EMPTY);
  const versionRef = useRef(0);
  const refresh = useCallback(async () => {
    const version = ++versionRef.current;
    const { data, error } = await read();
    if (version !== versionRef.current) return null;
    if (error) {
      console.warn(message, error.message || error);
      setState((current) => ({ ...current, error: say(error, message) }));
      return null;
    }
    setState({ data, loaded: true, error: "" });
    return data;
  }, [message, read]);
  useEffect(() => {
    if (!enabled) return undefined;
    void refresh();
    return () => {
      versionRef.current += 1;
      setState(EMPTY);
    };
  }, [enabled, refresh]);
  return [state, refresh];
}

// { [profileId]: name } of whoever made the reminders.
function useReminderAuthors(reminders) {
  const [names, setNames] = useState(NOBODY);
  const ids = useMemo(() => [...new Set(reminders.map((item) => item.created_by).filter(Boolean))].sort().join(","), [reminders]);
  useEffect(() => {
    if (!ids) return undefined;
    let current = true;
    listProfileNames(ids.split(",")).then(({ data }) => {
      if (current && data) setNames(Object.fromEntries(data.map((person) => [person.id, person.name])));
    }, () => {});
    return () => { current = false; };
  }, [ids]);
  return names;
}

/**
 * The invoices on credit of every client and the reminders to call them, kept up to date in real time.
 * - groups: groupCreditClients. ready: the invoices can be trusted, so they can be settled.
 * - dueReminders: the ones whose time has come, with their client and its open invoices, until they are attended or put aside.
 * `settle`, `saveReminder` and `attend` answer { ok, problem }.
 */
export function useQuoteCredits(userId) {
  const enabled = Boolean(userId);
  const [credits, readCredits] = useLatestList(listCredits, enabled, "No se pudieron cargar las facturas a crédito. Inténtalo de nuevo.");
  const [reminders, readReminders] = useLatestList(listCreditReminders, enabled, "No se pudieron leer los recordatorios. Inténtalo de nuevo.");
  const authors = useReminderAuthors(reminders.data);
  const clock = useServerClock(enabled);
  const { read: readClock, sync: syncClock } = clock;
  const [putAside, setPutAside] = useState(NOTHING);
  // Whoever is signed in now: an answer that arrives after signing out changes nothing.
  const userRef = useRef(userId);
  useEffect(() => {
    userRef.current = userId;
    setPutAside(NOTHING);
  }, [userId]);

  const groups = useMemo(() => groupCreditClients(credits.data, reminders.data, clock.now), [clock.now, credits.data, reminders.data]);

  const waiting = useMemo(() => {
    const byClient = new Map(groups.map((group) => [group.id, group]));
    return reminders.data
      .filter((item) => item.remind_at && !putAside.includes(`${item.id}:${item.updated_at}`))
      .filter((item) => byClient.get(item.client_id)?.open.length)
      .map((item) => ({ ...item, client: byClient.get(item.client_id).client, invoices: byClient.get(item.client_id).open }))
      .sort((a, b) => new Date(a.remind_at) - new Date(b.remind_at));
  }, [groups, putAside, reminders.data]);
  const dueReminders = useMemo(() => (clock.known ? waiting.filter((item) => isReminderDue(item, clock.now)) : NOTHING), [clock.known, clock.now, waiting]);

  const refresh = useCallback(async (changes) => {
    const tables = changes?.tables;
    const changed = (...names) => !tables?.size || names.some((name) => tables.has(name));
    const [invoices] = await Promise.all([
      !changed("orders", "accounts_receivable", "clients") || readCredits(),
      !changed("orders", "credit_custom_reminders") || readReminders(),
    ]);
    return Boolean(invoices);
  }, [readCredits, readReminders]);
  useOrdersRealtimeSync({ userId, scope: "quote-credits", refreshOrders: refresh, tables: REALTIME_TABLES });

  const dispatch = useCallback(async () => {
    const { error } = await dispatchDueReminders();
    if (error) console.warn("No se pudieron avisar los recordatorios de crédito:", error.message || error);
  }, []);
  useEffect(() => {
    if (enabled) void dispatch();
  }, [dispatch, enabled]);
  // The next reminder shows at its time, without waiting for the clock to tick.
  const nextAt = clock.known ? waiting.map((item) => new Date(item.remind_at).getTime()).find((time) => time > clock.now) ?? null : null;
  useEffect(() => {
    if (nextAt === null) return undefined;
    const delay = Math.min(Math.max(nextAt - (readClock() ?? Date.now()) + 250, 0), MAX_TIMEOUT_MS);
    const timer = setTimeout(async () => {
      await syncClock();
      await dispatch();
      void readReminders();
    }, delay);
    return () => clearTimeout(timer);
  }, [dispatch, nextAt, readClock, readReminders, syncClock]);

  const isStill = (id) => userRef.current === id;

  /**
   * Marks invoices as paid. `target`: { client, orderIds, items }; `payment`: { notes, method }. If they changed since they were chosen nothing is saved, and
   * `target` comes back with the ones that are left to confirm again.
   */
  const settle = async (target, payment) => {
    const actor = userId;
    const { data: fresh, error: readError } = await listCredits();
    if (!isStill(actor)) return { ok: false };
    if (readError) return { ok: false, problem: say(readError, "No se pudo revisar si las facturas cambiaron. Inténtalo de nuevo.") };
    const latest = reconcileCreditSettlement(target, fresh);
    if (!latest.unchanged) {
      void readCredits();
      return { ok: false, target: latest.target, problem: "Las facturas cambiaron. Revisa las que quedan y confirma de nuevo." };
    }
    const { error } = await settleCredits(target.items, payment);
    if (!isStill(actor)) return { ok: false };
    const rows = await readCredits();
    if (!error) return { ok: true };
    return {
      ok: false,
      target: rows ? reconcileCreditSettlement(target, rows).target : target,
      problem: say(error, "No se pudieron saldar las facturas. Revísalas antes de intentarlo de nuevo."),
    };
  };

  // `draft`: { remindAt, note }, as they were written in the window.
  const saveReminder = async (group, draft) => {
    const actor = userId;
    const at = zonedDatetimeLocalToUtcMs(draft.remindAt);
    const now = await syncClock();
    if (!isStill(actor)) return { ok: false };
    if (now === null) return { ok: false, problem: "No se pudo revisar la hora. Inténtalo de nuevo." };
    if (!(at > now)) return { ok: false, problem: "Elige una fecha y una hora que todavía no hayan pasado." };
    const { reminder } = group;
    const { error } = await saveCreditReminder({ clientId: group.id, reminder, remindAt: new Date(at).toISOString(), note: draft.note });
    if (!isStill(actor)) return { ok: false };
    const latest = await readReminders();
    if (!error) return { ok: true };
    const current = latest?.find((item) => item.client_id === group.id && item.visibility_scope === "cashier_shared");
    if (latest && (current?.id !== reminder?.id || current?.updated_at !== reminder?.updated_at)) {
      return { ok: false, isStale: true, problem: "Otra persona cambió este recordatorio. Ábrelo de nuevo para ver cómo quedó." };
    }
    return { ok: false, problem: say(error, "No se pudo guardar el recordatorio. Inténtalo de nuevo.") };
  };

  const attend = async (reminder) => {
    const actor = userId;
    const { error } = await acknowledgeCreditReminder(reminder);
    if (!isStill(actor)) return { ok: false };
    if (!error) setPutAside((current) => [...current, `${reminder.id}:${reminder.updated_at}`]);
    await readReminders();
    return error ? { ok: false, problem: say(error, "No se pudo marcar el recordatorio. Inténtalo de nuevo.") } : { ok: true };
  };

  // Closing the notice does not attend the reminders: they stay as overdue in the list.
  const dismiss = useCallback((items) => setPutAside((current) => [...current, ...items.map((item) => `${item.id}:${item.updated_at}`)]), []);

  return {
    groups,
    loading: !credits.loaded && !credits.error,
    // Only when there is nothing to show.
    error: credits.loaded ? "" : credits.error,
    staleProblem: credits.loaded ? credits.error : "",
    ready: credits.loaded && !credits.error,
    remindersProblem: reminders.error,
    authors,
    now: clock.now,
    dueReminders,
    refresh,
    settle,
    saveReminder,
    attend,
    dismiss,
  };
}
