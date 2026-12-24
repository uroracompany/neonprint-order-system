import { Icons } from "../../utils/icons";
import TrackingHeader from "./TrackingHeader";
import "./TrackingShell.css";

export default function TrackingShell({ showHelp = false, children }) {
  return (
    <div className="ctrk-page" lang="es">
      <div className="ctrk-container">
        <TrackingHeader showHelp={showHelp} />
        <main className="ctrk-main">{children}</main>
        <footer className="ctrk-footer">
          <Icons.Lock width={14} height={14} aria-hidden="true" />
          Este enlace es solo para ti. No lo compartas.
        </footer>
      </div>
    </div>
  );
}
