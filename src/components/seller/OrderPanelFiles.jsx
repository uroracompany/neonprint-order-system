// The work of an order: what Diseño wrote (OrderPanelWork), and the Voucher and the files as rows of the panel's list.
// Sales sees the production files with their status; a Semi-Administrador (`withAllFiles`) also sees the other
// attachments and the references.
import { useState } from "react";
import { getFileNameFromUrl, getProductionAreaLabel } from "../../utils/constants";
import { getOrderFiles, getReferenceImages } from "../../utils/orderAssets";
import { openOrderAssetUrl } from "../../utils/fileAccess";
import { getProductionFileStatusLabel, getProductionFiles } from "../../utils/production";
import { toUserMessage } from "../../utils/userFacingError";
import OrderVoucherPreview from "../orders/OrderVoucherPreview";
import BoardNote from "../workbench/BoardNote";
import BoardIcon from "../workbench/orderboard/BoardIcon";

function listFiles(order, withAllFiles) {
  const files = getProductionFiles(order).map((file) => {
    const url = file.url || file.file_url || "";
    const fileName = String(file.filename || getFileNameFromUrl(url) || "").trim();
    const area = file.production_area_code ? getProductionAreaLabel(file.production_area_code) : "";
    return {
      url,
      fileName,
      name: String(file.public_label ?? "").trim() || fileName || "Archivo",
      detail: [area, file.status ? getProductionFileStatusLabel(file.status) : ""].filter(Boolean).join(" · "),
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

function FileRow({ file }) {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState("");
  const download = async () => {
    setOpening(true);
    setError("");
    try {
      await openOrderAssetUrl({ url: file.url, fileName: file.fileName, download: true });
    } catch (openError) {
      setError(toUserMessage(openError, "No se pudo descargar el archivo. Inténtalo de nuevo.", { context: "OrderPanelFiles" }).message);
    } finally {
      setOpening(false);
    }
  };
  return (
    <div>
      <button type="button" className="sp-file" disabled={opening || !file.url} onClick={download}>
        <BoardIcon name="file" />
        <span><b><span className="ob-sr-only">Descargar</span>{" "}{file.name}</b>{file.detail && <small>{file.detail}</small>}</span>
        <BoardIcon name="download" size={17} />
      </button>
      {error && <BoardNote>{error}</BoardNote>}
    </div>
  );
}

export function OrderPanelWork({ order, loading = false }) {
  // The list brings it; other answers only bring the order's status.
  if (order.description === undefined && loading) return <p className="bw-muted" role="status">Cargando el trabajo…</p>;
  if (order.description === undefined) return <p className="bw-muted">No se pudo cargar el trabajo. Cierra la orden y ábrela otra vez.</p>;
  const description = String(order.description || "").trim();
  const details = [order.material, order.termination_type].map((value) => String(value || "").trim()).filter(Boolean).join(" · ");
  return (
    <section className="sp-work">
      <h3>Trabajo</h3>
      <p className={description ? "sp-work__text" : "bw-muted"}>{description || "Diseño agrega la descripción, el material y los archivos."}</p>
      {details && <p className="bw-muted">{details}</p>}
    </section>
  );
}

// The Voucher does not wait for the rest of the files.
export default function OrderPanelFiles({ order, loading = false, withAllFiles = false }) {
  return (
    <>
      {order.preview_image && <OrderVoucherPreview order={order} title="Voucher" headingLevel="h3" className="sp-voucher" />}
      {!loading && listFiles(order, withAllFiles).map((file, index) => <FileRow key={`${file.url}-${index}`} file={file} />)}
    </>
  );
}
