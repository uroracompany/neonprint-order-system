import ProductionFileRow from "../production/ProductionFileRow";
import { getFileNameFromUrl, getProductionAreaLabel, PRODUCTION_FILE_STATUS } from "../../utils/constants";
import { getProductionFileStatusLabel, getProductionFiles } from "../../utils/production";
import "./SalesOrderFiles.css";

const KNOWN_STATUSES = [
  PRODUCTION_FILE_STATUS.PENDING,
  PRODUCTION_FILE_STATUS.IN_PRODUCTION,
  PRODUCTION_FILE_STATUS.IN_TERMINATION,
  PRODUCTION_FILE_STATUS.COMPLETED,
];

// Owner decision 2026-12-16: Sales sees its order's files the way Production does (name, size, area, download and the
// production status), but the status can never be changed from Sales. Reference images belong to Diseño and are not
// shown here.
export default function SalesOrderFiles({ order }) {
  const files = getProductionFiles(order);
  const count = files.length;

  return (
    <section className="ps-sales-order-files" aria-label="Archivos de la orden">
      <div className="ps-sales-order-files__toolbar">
        <span className="ps-sales-order-files__count">{count.toLocaleString("es-DO")} {count === 1 ? "archivo" : "archivos"}</span>
      </div>
      {count > 0 ? (
        <div className="ps-sales-order-files__list">
          {files.map((file, index) => {
            const url = file.url || file.file_url || "";
            const fileName = String(file.filename || getFileNameFromUrl(url) || "").trim();
            const referenceName = String(file.public_label ?? "").trim();
            const status = KNOWN_STATUSES.includes(file.status) ? file.status : PRODUCTION_FILE_STATUS.PENDING;
            const areaLabel = file.production_area_code ? getProductionAreaLabel(file.production_area_code) : "";
            return (
              <ProductionFileRow
                key={file.id || `${url}-${index}`}
                statusLocked
                title={referenceName || fileName || "Sin referencia"}
                fileName={fileName}
                url={url}
                status={status}
                statusTone={status}
                statusLabel={getProductionFileStatusLabel(status)}
              >
                {areaLabel && <span className="pp-file-row__owner">Área: {areaLabel}</span>}
              </ProductionFileRow>
            );
          })}
        </div>
      ) : (
        <p className="ps-sales-order-files__empty" role="status">Diseño aún no ha subido los archivos de producción.</p>
      )}
    </section>
  );
}
