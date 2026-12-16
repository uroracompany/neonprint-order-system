import { useSyncExternalStore } from "react";
import { getServerReachable, subscribeToServerReachability } from "../utils/resilientFetch";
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

// Shown on every screen while the browser is offline or the last data request could not reach the
// server, so a failed refresh never leaves stale data looking current (F8-03).
export default function ConnectionStatusBanner() {
  const browserOnline = useSyncExternalStore(subscribeToBrowserOnline, getBrowserOnline, () => true);
  const serverReachable = useSyncExternalStore(subscribeToServerReachability, getServerReachable, () => true);

  if (browserOnline && serverReachable) return null;

  return (
    <div className="csb-banner" role="status" aria-live="polite">
      <strong className="csb-title">Sin conexión con el servidor.</strong>
      <span className="csb-text">
        Lo que ves puede no estar actualizado y los cambios no se guardarán hasta que vuelva la conexión.
      </span>
    </div>
  );
}
