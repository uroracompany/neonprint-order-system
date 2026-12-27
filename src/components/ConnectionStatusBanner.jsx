import { useSyncExternalStore } from "react";
import useNewVersion from "../hooks/useNewVersion";
import { isAnyListLate, subscribeToFreshness } from "../utils/freshness";
import { getServerReachable, subscribeToServerReachability } from "../utils/resilientFetch";
import BoardIcon from "./workbench/orderboard/BoardIcon";
import "../css-components/ConnectionStatusBanner.css";

const getBrowserOnline = () => (typeof navigator === "undefined" ? true : navigator.onLine !== false);

const subscribeToBrowserOnline = (listener) => {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
};

// The tracking of a client is opened for a moment and not worked in.
const isWorkWindow = () => !window.location.pathname.startsWith("/track/");

// Shown on every screen while the browser is offline, the last data request could not reach the server or it does not answer
// the lists in time, so a failed refresh never leaves stale data looking current (F8-03, ADR 0017). Without a problem, it offers the new version
// of the system: a window left open for days goes on with the old one.
export default function ConnectionStatusBanner() {
  const browserOnline = useSyncExternalStore(subscribeToBrowserOnline, getBrowserOnline, () => true);
  const serverReachable = useSyncExternalStore(subscribeToServerReachability, getServerReachable, () => true);
  const isOld = useNewVersion(isWorkWindow());
  const isLate = useSyncExternalStore(subscribeToFreshness, isAnyListLate, () => false);

  const isOffline = !browserOnline || !serverReachable;
  if (!isOffline && !isLate) {
    return isOld ? (
      <div className="ob-root">
        <div className="csb-banner" data-tone="delivery" role="status">
          <BoardIcon name="refresh" size={24} strokeWidth={2} />
          <span><strong>Hay una versión nueva</strong>Guarda lo que estés escribiendo y actualiza.</span>
          <button type="button" className="csb-banner__button" onClick={() => window.location.reload()}>Actualizar</button>
        </div>
      </div>
    ) : null;
  }

  return (
    <div className="ob-root">
      <div className="csb-banner" data-tone="sales" role="status" aria-live="polite">
        <BoardIcon name={isOffline ? "offline" : "clock"} size={24} strokeWidth={2} />
        <span>
          <strong>{isOffline ? "Sin conexión" : "El sistema va lento"}</strong>
          {isOffline
            ? "Lo que ves puede no estar al día y los cambios no se guardarán hasta que vuelva el internet."
            : "Lo que ves puede no estar al día. Se actualiza solo en cuanto el servidor responda."}
        </span>
      </div>
    </div>
  );
}
