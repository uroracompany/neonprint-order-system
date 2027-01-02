// The files of an order for who does not change them: where each one goes and its download. Control de caja sees the production files;
// a Semi-Administrador (`withAllFiles`) also sees the other attachments and the references.
import { useState } from "react";
import { getFileNameFromUrl } from "../../utils/constants";
import { getOrderFiles, getReferenceImages } from "../../utils/orderAssets";
import { openOrderAssetUrl } from "../../utils/fileAccess";
import { getProductionFileStatusLabel, getProductionFiles } from "../../utils/production";
import { describeWorkPlace } from "../../utils/productionWork";
import { toUserMessage } from "../../utils/userFacingError";
import DesignerAssetReviewDrawer from "../designer/DesignerAssetReviewDrawer";
import OrderFileThumbnail from "./OrderFileThumbnail";
import BoardNote from "../workbench/BoardNote";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import OrderEmpty from "../workbench/orderpage/OrderEmpty";
import OrderFileCard from "../workbench/orderpage/OrderFileCard";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";

function listFiles(order, withAllFiles) {
  const files = getProductionFiles(order).map((file) => {
    const url = file.url || file.file_url || "";
    const fileName = String(file.filename || getFileNameFromUrl(url) || "").trim();
    const area = file.production_area_code ? describeWorkPlace(file) : "";
    return {
      url,
      fileName,
      name: String(file.public_label ?? "").trim() || fileName || "Archivo",
      detail: [area, file.person_name, file.status ? getProductionFileStatusLabel(file.status) : ""].filter(Boolean).join(" · "),
    };
  });
  if (!withAllFiles) return files;
  const references = getReferenceImages(order);
  const known = new Set([...files.map((file) => file.url), ...references]);
  const others = [...new Set(getOrderFiles(order))].filter((url) => !known.has(url)).map((url) => {
    const saved = order.order_production_files?.find((file) => (file?.url || file?.file_url) === url);
    const fileName = saved?.filename || getFileNameFromUrl(url);
    return { url, fileName, name: saved?.public_label || fileName, detail: "Otro adjunto" };
  });
  return [
    ...files,
    ...others,
    ...references.map((url, index) => ({ url, fileName: getFileNameFromUrl(url), name: `Referencia ${index + 1}`, detail: "Imagen de referencia" })),
  ];
}

function FileCard({ file, onView }) {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState("");
  const download = async () => {
    setOpening(true);
    setError("");
    try {
      await openOrderAssetUrl({ url: file.url, fileName: file.fileName, download: true });
    } catch (openError) {
      setError(toUserMessage(openError, "No se pudo descargar el archivo. Inténtalo de nuevo.", { context: "OrderFilesCard" }).message);
    } finally {
      setOpening(false);
    }
  };
  return (
    <OrderFileCard
      fileName={file.fileName}
      name={file.name}
      picture={<OrderFileThumbnail url={file.url} name={file.fileName} />}
      details={file.detail && <span>{file.detail}</span>}
      busy={opening}
      onView={onView}
      aside={(
        <button type="button" className="op-button" aria-label={`Descargar ${file.name}`} disabled={opening || !file.url} onClick={download}>
          <BoardIcon name="download" size={16} /><span>Descargar</span>
        </button>
      )}
      note={error && <BoardNote>{error}</BoardNote>}
    />
  );
}

// `loading`: they are still on their way. `empty`: { title, hint }, what to say when there are none. `onRetry` asks for the order again.
export default function OrderFilesCard({ order, loading, withAllFiles = false, empty, onRetry }) {
  const [viewed, setViewed] = useState(null);
  const isKnown = Array.isArray(order.order_production_files);
  const files = isKnown ? listFiles(order, withAllFiles) : [];

  let content;
  if (files.length) {
    content = (
      <ul className="op-files">
        {files.map((file, index) => (
          <FileCard key={`${file.url}-${index}`} file={file} onView={() => setViewed({ url: file.url, name: file.fileName, centered: true })} />
        ))}
      </ul>
    );
  } else if (isKnown) content = <OrderEmpty icon="file" {...empty} wide />;
  else if (loading) content = <p className="bw-muted" role="status">Cargando los archivos…</p>;
  else content = <BoardNote action={{ label: "Reintentar", onClick: onRetry }}>No se pudieron cargar los archivos.</BoardNote>;

  return (
    <OrderPageCard title="Archivos" className="op-wide" aside={files.length > 0 && <small>{files.length === 1 ? "1 archivo" : `${files.length} archivos`}</small>}>
      {content}
      {viewed && <DesignerAssetReviewDrawer key={viewed.url} asset={viewed} centered onClose={() => setViewed(null)} />}
    </OrderPageCard>
  );
}
