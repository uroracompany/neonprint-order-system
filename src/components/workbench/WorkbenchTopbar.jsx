// Shared top bar of the order workbench (ADR 0008; extracted from Designer in stage 1A of plan
// 20261216-seller-semiadmin-admin-modules, extended for Caja in stage 2 of plan 20261221-caja-reusable-components).
// Each section adapts it by props:
// - `children`: the section's own buttons (Caja: "Mis órdenes / Créditos"; catalog shortcuts…), placed between
//   "Nueva Orden" and "Recargar". "Nueva Orden" only shows when `onNewOrder` is given.
// - `notifications`: the bell, already configured.
// - `section`: the section's class set and title markup, so each one keeps its look while the page stylesheets still
//   differ ("pd" Diseño/Administración, "pq" Caja). Ventas uses BoardHeader (orderboard/). Stage 7 of the plan unifies the styles.
import Logo from "../../assets/images/logo-neonprint.jpg";
import { Icons } from "../../utils/icons";
import "../../css-components/page-seller.css";
import "../../css-components/page-designer.css";

const TOPBAR_SECTIONS = {
  pd: {
    header: "pd-topbar", left: "pd-topbar-left", titleGroup: "pd-header-title-group", logo: "pd-header-logo",
    copy: undefined, TitleTag: "div", title: "pd-page-title", date: "pd-page-date", right: "pd-topbar-right",
    refresh: "ps-icon-btn", logout: "ps-icon-btn pd-logout-btn", logoutTitle: undefined,
  },
  pq: {
    header: "pq-header", left: "pq-header-left", titleGroup: null, logo: "pq-header-logo",
    copy: "pq-header-brand-copy", TitleTag: "h1", title: "pq-header-title", date: "pq-page-date", right: "pq-header-actions",
    refresh: "pq-icon-btn", logout: "pq-logout-btn", logoutTitle: "Cerrar sesión",
  },
};

export default function WorkbenchTopbar({
  title,
  dateLabel,
  onNewOrder,
  newOrderLabel = "Nueva Orden",
  onRefresh,
  notifications = null,
  onLogout,
  section = "pd",
  children = null,
}) {
  const classes = TOPBAR_SECTIONS[section] || TOPBAR_SECTIONS.pd;
  const { TitleTag } = classes;
  const brand = (
    <>
      {/* Logo */}
      <img src={Logo} alt="Logo NeonPrint" className={classes.logo} />
      <div className={classes.copy}>
        <TitleTag className={classes.title}>{title}</TitleTag>
        <div className={classes.date}>{dateLabel}</div>
      </div>
    </>
  );
  return (
    <header className={classes.header}>
      <div className={classes.left}>
        {classes.titleGroup ? <div className={classes.titleGroup}>{brand}</div> : brand}
      </div>

      {/* Right side of the top bar */}
      <div className={classes.right}>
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
          <button className={classes.refresh} onClick={onRefresh} title="Recargar" aria-label="Recargar">
            <Icons.Refresh />
          </button>
        )}

        {notifications}
        {onLogout && (
          <button
            className={classes.logout}
            type="button"
            onClick={onLogout}
            aria-label="Cerrar sesión"
            title={classes.logoutTitle}
          >
            <Icons.Logout />
          </button>
        )}
      </div>
    </header>
  );
}
