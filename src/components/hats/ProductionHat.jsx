// The role of Producción for Administración: the files of the order in all its areas, and the page of the one that is opened.
// Mount it with the order's id as key.
// - view: presentAdminOrder. names: { [id]: name }. draw(content, key): puts it in the frame of the page. onRefresh(): reads the order again.
import { useCallback, useMemo, useState } from "react";
import { useFileSteps } from "../../hooks/useFileSteps";
import { useLatestRead } from "../../hooks/useLatestRead";
import { useProductionThumbnails } from "../../hooks/useProductionThumbnails";
import { useShopAreas } from "../../hooks/useShopAreas";
import { listOpenWork, listReturnedWork } from "../../services/productionService";
import { STEP, getAreaPrinters, getFileStep, getPrinterQueues, getProductionWork } from "../../utils/productionWork";
import LastFileWindow from "../production/LastFileWindow";
import ProblemWindow from "../production/ProblemWindow";
import ProductionOrderPage from "../production/ProductionOrderPage";
import StopWindow from "../production/StopWindow";
import BoardNote from "../workbench/BoardNote";
import OrderPageLoading from "../workbench/orderpage/OrderPageLoading";
import ProductionHatPage from "./ProductionHatPage";

const toArea = ({ code, label, leader_id: leaderId }, printers) => ({
  code,
  label,
  leaderId,
  isRoom: Boolean(leaderId),
  printers: getAreaPrinters(printers.filter((printer) => printer.is_active), code),
});

export default function ProductionHat({ view, names, people, primary, draw, onPlace, onPrimary, onRefresh, onMessage, onBack }) {
  const { order } = view;
  const shop = useShopAreas();
  const [openFile, setOpenFile] = useState(null);
  const readReturned = useCallback(() => listReturnedWork([order.id]), [order.id]);
  const returned = useLatestRead(readReturned, { name: "lo que Entrega devolvió" });
  const returns = useMemo(() => returned.data && Object.fromEntries(returned.data.map((item) => [item.order_id, item])), [returned.data]);

  const areas = useMemo(() => shop.areas.map((area) => toArea(area, shop.printers)), [shop.areas, shop.printers]);
  const work = useMemo(() => areas.flatMap((area) => getProductionWork([order], { area, people: names, returns: returns || undefined })), [areas, names, order, returns]);
  const thumbnails = useProductionThumbnails(useMemo(() => work.map((item) => item.file.order_file_id).filter(Boolean), [work]));
  // Only to choose a printer: what each one already has, of any order.
  const queue = useLatestRead(listOpenWork, { enabled: work.some((item) => item.step === STEP.SHARE), name: "el trabajo de las impresoras" });
  const areaOf = (item) => areas.find((area) => area.code === item.file.production_area_code);
  const getQueues = (item) => getPrinterQueues((queue.data || []).map((file) => ({ file, step: getFileStep(file) })), areaOf(item).printers);

  const steps = useFileSteps({ returns, refresh: () => Promise.all([onRefresh(), returned.refresh()]), onMessage });
  const actions = { ...steps.actions, view: (item) => setOpenFile(item.id) };
  const handleAction = (key, item, value) => void actions[key](item, value);

  if (shop.failed && !shop.loaded) {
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
          area={areaOf(opened)}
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
          getQueues={getQueues}
          onAction={handleAction}
          onPlace={onPlace}
          onPrimary={onPrimary}
          onBack={onBack}
        />,
      )}
      {steps.reporting && <ProblemWindow item={steps.reporting} designer={names[steps.reporting.order.order.designer_id]} busy={steps.saving.has(steps.reporting.id)} onConfirm={steps.report} onClose={steps.stopReporting} />}
      {steps.stopping && <StopWindow item={steps.stopping} others={[]} busy={steps.saving.has(steps.stopping.id)} onConfirm={steps.stop} onClose={steps.cancelStop} />}
      {steps.delivering && <LastFileWindow item={steps.delivering} returned={returns?.[order.id]} busy={steps.saving.has(steps.delivering.id)} onClose={steps.stopDelivering} onConfirm={steps.deliver} />}
    </>
  );
}
