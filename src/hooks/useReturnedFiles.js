import { useEffect, useMemo } from "react";
import { ALARM_EVERY_MS, playAlarmSound } from "../utils/notificationSound";
import { getReturnedFiles } from "../utils/orderStage";
import { useKeptState } from "./useKeptState";

const NOTHING_CLOSED = [];
const getKey = ({ file }) => `${file.id} ${file.problem_at}`;

/**
 * The files that Producción sent back and wait for whoever designed the order (ADR 0018): [{ order, file }]. A bell rings every
 * half minute until each one is answered, except while its order is open, which is where it is answered.
 * - orders: the ones that this person designs. openId: the order that is open. isSoundOn: what the person chose for the sounds.
 * `shown`: the ones for the bar; `close()` puts them away, and the next one that comes back shows it again.
 */
export function useReturnedFiles({ orders, userId, openId = null, isSoundOn = true }) {
  const [closed, setClosed] = useKeptState(`returned-files-${userId}`, NOTHING_CLOSED);
  const waiting = useMemo(
    () => orders.flatMap((order) => (order.id === openId ? [] : getReturnedFiles(order).map((file) => ({ order, file })))),
    [openId, orders],
  );
  const shown = waiting.filter((item) => !closed.includes(getKey(item)));

  const isRinging = isSoundOn && waiting.length > 0;
  useEffect(() => {
    if (!isRinging) return undefined;
    playAlarmSound();
    const timer = setInterval(playAlarmSound, ALARM_EVERY_MS);
    return () => clearInterval(timer);
  }, [isRinging]);

  return { shown, close: () => setClosed((current) => [...current, ...shown.map(getKey)]) };
}
