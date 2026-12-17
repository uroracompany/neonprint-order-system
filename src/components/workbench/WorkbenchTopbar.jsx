// Shared top bar of the order workbench (stage 1A of plan 20261216-seller-semiadmin-admin-modules). Same markup and
// classes the Designer page used inline. Module-specific buttons (catalog shortcuts, profile…) come in as children and
// sit between "Nueva Orden" and "Recargar"; the notification bell comes in already configured.
import Logo from "../../assets/images/logo-neonprint.jpg";
import { Icons } from "../../utils/icons";
import "../../css-components/page-seller.css";
import "../../css-components/page-designer.css";

export default function WorkbenchTopbar({
  title,
  dateLabel,
  onNewOrder,
  newOrderLabel = "Nueva Orden",
  onRefresh,
  notifications = null,
  onLogout,
  children = null,
}) {
  return (
    <header className="pd-topbar">
      <div className="pd-topbar-left">
        <div className="pd-header-title-group">
          {/* Logo */}
          <img src={Logo} alt="Logo NeonPrint" className="pd-header-logo" />
          <div>
            <div className="pd-page-title">{title}</div>
            <div className="pd-page-date">{dateLabel}</div>
          </div>
        </div>
      </div>

      {/* Right side of the top bar */}
      <div className="pd-topbar-right">
        {onNewOrder && (
          <button
            className="ps-topbar-new-btn"
            type="button"
            onClick={onNewOrder}
            aria-label="Nueva orden"
          >
            <div className="ps-topbar-new-inner"><Icons.Plus /> {newOrderLabel}</div>
            <div className="ps-topbar-new-stripe" />
          </button>
        )}
        {children}
        {onRefresh && (
          <button className="ps-icon-btn" onClick={onRefresh} title="Recargar" aria-label="Recargar">
            <Icons.Refresh />
          </button>
        )}

        {notifications}
        {onLogout && (
          <button
            className="ps-icon-btn pd-logout-btn"
            type="button"
            onClick={onLogout}
            aria-label="Cerrar sesión"
          >
            <Icons.Logout />
          </button>
        )}
      </div>
    </header>
  );
}
