// The materials or the finishes of the shop, with how much each one was used this month. `kind`: "material" or "termination".
import { useMemo, useState } from "react";
import { useLatestRead } from "../../hooks/useLatestRead";
import { listWorkshopUse } from "../../services/adminBusinessService";
import { countOf, getMonthName } from "../../utils/businessSummaryView";
import { getProductionAreaLabel } from "../../utils/constants";
import { getMinimumDeliveryDate } from "../../utils/deliveryDate";
import { CATALOGS } from "../../utils/workshopCatalogs";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import { doColumn, factColumn, nameColumn } from "./AdminColumns";
import AdminTable from "./AdminTable";
import CatalogItemWindow from "./CatalogItemWindow";
import "./Admin.css";

export default function CatalogList({ kind, userId, choice, onMessage }) {
  const catalog = CATALOGS[kind];
  const items = useLatestRead(catalog.list, { name: catalog.items });
  const use = useLatestRead(listWorkshopUse, { name: "el uso del taller" });
  // { item }, with null for a new one.
  const [dialog, setDialog] = useState(null);
  const columns = useMemo(() => [
    nameColumn(catalog.title, { icon: catalog.icon }),
    factColumn("area", "Área", (view) => view.area),
    factColumn("use", `Se usó en ${getMonthName(getMinimumDeliveryDate())}`, (view) => view.use, { isTag: true }),
    doColumn("Editar"),
  ], [catalog]);
  const views = useMemo(() => (items.data || []).map((item) => {
    const used = Number((use.data || []).find((row) => row.kind === kind && row.name.toLowerCase() === item.name.toLowerCase())?.orders || 0);
    return { id: item.id, client: item.name, order: item, area: getProductionAreaLabel(item.production_area_code), use: use.data ? used ? countOf(used, "orden", "órdenes") : "Sin usar" : "—", primary: { key: "edit", label: "Editar" } };
  }), [items.data, kind, use.data]);
  const saved = (message) => {
    setDialog(null);
    onMessage(message);
    void items.refresh();
  };

  return (
    <div className="ob-root">
      <div className="ad-bar">
        {choice}
        <button type="button" className="ob-primary" onClick={() => setDialog({ item: null })}><BoardIcon name="plus" size={17} strokeWidth={2.6} />{catalog.add}</button>
      </div>
      <AdminTable
        items={catalog.items}
        screen={`admin-${kind}`}
        userId={userId}
        columns={columns}
        views={views}
        loading={items.loading}
        failed={items.failed}
        onRetry={items.refresh}
        empty={{ icon: catalog.icon, tone: "production", ...catalog.empty }}
        onAction={(_action, item) => setDialog({ item })}
      />
      {dialog && <CatalogItemWindow kind={kind} item={dialog.item} onSaved={saved} onClose={() => setDialog(null)} />}
    </div>
  );
}
