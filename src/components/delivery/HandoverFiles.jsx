// The pictures of what is handed over. `files`: getHandoverFiles. `thumbnails`: useProductionThumbnails.
// - HandoverGallery: the card of the open order; each picture opens bigger.
// - HandoverStrip: a few small ones, for a window.
import { useState } from "react";
import { countWorks } from "../../utils/deliveryOrderView";
import DesignerAssetReviewDrawer from "../designer/DesignerAssetReviewDrawer";
import WorkArt from "../production/WorkArt";
import { WorkTag } from "../production/WorkTags";
import OrderEmpty from "../workbench/orderpage/OrderEmpty";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import "../production/WorkCard.css";
import "./Delivery.css";

export function HandoverStrip({ files, thumbnails }) {
  return (
    <span className="dl-strip" aria-hidden="true">
      {files.slice(0, 3).map(({ id, file }) => <span key={id} className="pw-art"><WorkArt file={file} thumbnails={thumbnails} /></span>)}
    </span>
  );
}

export default function HandoverGallery({ files, thumbnails }) {
  const [viewing, setViewing] = useState(null);
  return (
    <OrderPageCard title="Lo que se entrega" className="op-wide" aside={files.length > 0 && <small>{countWorks(files.length)}</small>}>
      {files.length ? (
        <ul className="dl-gallery">
          {files.map((item) => (
            <li key={item.id}>
              <button type="button" aria-label={`Ver ${item.name}`} title="Ver más grande" onClick={() => setViewing(item.file)}>
                <span className="pw-art"><WorkArt file={item.file} thumbnails={thumbnails} /></span>
                <b title={item.name}>{item.name}</b>
                <small>{item.place}</small>
                {!item.isReady && <span className="dl-gallery__again"><WorkTag tone="late">Se está repitiendo</WorkTag></span>}
              </button>
            </li>
          ))}
        </ul>
      ) : <OrderEmpty icon="file" title="Sin archivos" hint="Esta orden no tiene archivos de Producción." wide />}
      {viewing && <DesignerAssetReviewDrawer asset={{ url: viewing.url, name: viewing.filename, centered: true }} centered onClose={() => setViewing(null)} />}
    </OrderPageCard>
  );
}
