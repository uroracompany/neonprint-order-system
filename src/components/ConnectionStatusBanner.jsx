import { useSyncExternalStore } from "react";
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

// Shown on every screen while the browser is offline or the last data request could not reach the
// server, so a failed refresh never leaves stale data looking current (F8-03).
export default function ConnectionStatusBanner() {
  const browserOnline = useSyncExternalStore(subscribeToBrowserOnline, getBrowserOnline, () => true);
  const serverReachable = useSyncExternalStore(subscribeToServerReachability, getServerReachable, () => true);

  if (browserOnline && serverReachable) return null;

  return (
    <div className="ob-root">
      <div className="csb-banner" data-tone="sales" role="status" aria-live="polite">
        <BoardIcon name="offline" size={24} strokeWidth={2} />
        <span>
          <strong>Sin conexión</strong>
          Lo que ves puede no estar al día y los cambios no se guardarán hasta que vuelva el internet.
        </span>
      </div>
    </div>
  );
}
