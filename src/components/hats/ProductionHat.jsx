// The role of Producción for Administración: the files of the order in all its areas, and the page of the one that is opened.
// Mount it with the order's id as key.
// - view: presentAdminOrder. names: { [id]: name }. draw(content, key): puts it in the frame of the page. onRefresh(): reads the order again.
import { useMemo, useState } from "react";
import { useShopWork } from "../../hooks/useShopWork";
import ProductionOrderPage from "../production/ProductionOrderPage";
import WorkWindows from "../production/WorkWindows";
import BoardNote from "../workbench/BoardNote";
import OrderPageLoading from "../workbench/orderpage/OrderPageLoading";
import ProductionHatPage from "./ProductionHatPage";

export default function ProductionHat({ view, names, people, primary, draw, onPlace, onPrimary, onRefresh, onMessage, onBack }) {
  const { order } = view;
  const [openFile, setOpenFile] = useState(null);
  const shop = useShopWork({ orders: useMemo(() => [order], [order]), names, refreshOrders: onRefresh, onMessage });
  const { work, steps, thumbnails } = shop;
  const actions = { ...steps.actions, view: (item) => setOpenFile(item.id) };
  const handleAction = (key, item, value) => void actions[key](item, value);

  if (shop.failed) {
    return draw(<div className="ob-root op"><BoardNote action={{ label: "Reintentar", onClick: shop.refresh }}>No se pudieron cargar los departamentos. Revisa tu conexión.</BoardNote></div>);
  }
  if (!shop.loaded) return draw(<OrderPageLoading />);
  const opened = work.find((item) => item.id === openFile);
  const own = new Set(work.map((item) => item.id));
  return (
    <>
      {opened ? draw(
        <ProductionOrderPage
          key={opened.id}
          item={opened}
          area={shop.areaOf(opened)}
          isLeader
          own={own}
          names={names}
          revision={order.updated_at}
          onAction={handleAction}
          onOpenFile={setOpenFile}
          onBack={() => setOpenFile(null)}
          busy={steps.saving.has(opened.id)}
          downloading={steps.downloading.has(opened.id)}
        />,
        opened.id,
      ) : draw(
        <ProductionHatPage
          view={view}
          work={work}
          unplaced={(order.order_production_files || []).filter((file) => !file.production_area_code && file.design_asset_role !== "reference").length}
          thumbnails={thumbnails}
          movedId={steps.movedId}
          saving={steps.saving}
          downloading={steps.downloading}
          people={people}
          primary={primary}
          getQueues={shop.getQueues}
          onAction={handleAction}
          onPlace={onPlace}
          onPrimary={onPrimary}
          onBack={onBack}
        />,
      )}
      <WorkWindows steps={steps} names={names} returns={shop.returns} />
    </>
  );
}
