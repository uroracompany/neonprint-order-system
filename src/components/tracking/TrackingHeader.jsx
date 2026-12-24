import NeonLogo from "../../assets/images/logo-neonprint.jpg";
import { WhatsAppIcon } from "./TrackingIcons";

export default function TrackingHeader({ showHelp }) {
  return (
    <header className="ctrk-header">
      <span className="ctrk-brand">
        <img src={NeonLogo} alt="" width="44" height="44" />
        NeonPrint
      </span>
      {showHelp && (
        <a className="ctrk-pill" href="#ayuda">
          <WhatsAppIcon />
          Ayuda
        </a>
      )}
    </header>
  );
}
