// The work of an order: what Diseño wrote, its files to download and the Voucher. Sales sees the production files with
// their status; a Semi-Administrador (`withAllFiles`) also sees the other attachments and the references.
import { useState } from "react";
import { getFileNameFromUrl, getProductionAreaLabel } from "../../utils/constants";
import { getOrderFiles, getReferenceImages } from "../../utils/orderAssets";
import { openOrderAssetUrl } from "../../utils/fileAccess";
import { getProductionFileStatusLabel, getProductionFiles } from "../../utils/production";
import { toUserMessage } from "../../utils/userFacingError";
import OrderVoucherPreview from "../orders/OrderVoucherPreview";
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
    <>
      <button type="button" className="sp-file" aria-label={`Descargar ${file.name}`} disabled={opening || !file.url} onClick={download}>
        <BoardIcon name="file" />
        <span><b>{file.name}</b>{file.detail && <small>{file.detail}</small>}</span>
        <BoardIcon name="download" size={17} />
      </button>
      {error && <p className="sw-note" data-tone="returned" role="alert">{error}</p>}
    </>
  );
}

export default function OrderPanelFiles({ order, loading = false, withAllFiles = false }) {
  if (loading) return <p className="sw-muted" role="status">Cargando el trabajo…</p>;
  // Only the list's data arrived.
  if (order.description === undefined) return <p className="sw-muted">No se pudo cargar el trabajo. Cierra la orden y ábrela otra vez.</p>;
  const files = listFiles(order, withAllFiles);
  const description = String(order.description || "").trim();
  const specs = [order.material, order.termination_type].map((value) => String(value || "").trim()).filter(Boolean).join(" · ");
  if (!description && !specs && !files.length && !order.preview_image) {
    return <p className="sw-muted">Diseño agrega la descripción, el material y los archivos.</p>;
  }
  return (
    <>
      <section className="sp-block">
        <h3>Trabajo</h3>
        <p className={description ? "sp-block__text" : "sw-muted"}>{description || "Diseño agrega la descripción."}</p>
        {specs && <p className="sw-muted">{specs}</p>}
      </section>
      {order.preview_image && <OrderVoucherPreview order={order} title="Voucher" className="sp-block sp-voucher" />}
      {files.length > 0 && (
        <section className="sp-block">
          <h3>Archivos</h3>
          {files.map((file, index) => <FileRow key={`${file.url}-${index}`} file={file} />)}
        </section>
      )}
    </>
  );
}
