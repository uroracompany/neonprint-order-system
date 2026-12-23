// A section of the panel that is one list (ADR 0008): filters with counter tabs on top, then a titled surface with the
// main action, the content and its pages. Órdenes, Créditos, Clientes, Materiales and Equipo compose it.
import { Pagination } from "../ui/Pagination";
import WorkbenchFilters from "./WorkbenchFilters";
import "../../css-components/page-production.css";
import "./WorkbenchListSection.css";

export default function WorkbenchListSection({ filters, quickFilters = null, kicker, title, action = null, cards = false, pagination = null, className = "", children }) {
  return (
    <div className={`pd-root ps-seller-workbench wb-list${className ? ` ${className}` : ""}`}>
      <section className="pq-section pd-dashboard-orders">
        <WorkbenchFilters countLive {...filters}>
          {quickFilters && <div className="wb-list__quick-filters">{quickFilters}</div>}
        </WorkbenchFilters>
        <div className={`pp-workbench-panel${cards ? " pp-workbench-panel--cards" : ""}`}>
          <div className="pp-workbench-heading">
            <div>
              <span className="pp-workbench-kicker">{kicker}</span>
              <h3>{title}</h3>
            </div>
            {action}
          </div>
          <div className="pp-workbench-body">
            {children}
            {pagination && <div className="pd-card-pagination"><Pagination {...pagination} /></div>}
          </div>
        </div>
      </section>
    </div>
  );
}
