// A file on its way: the row fills up with blue as it goes and ends in green.
// - status: "queued", "uploading", "done" or "failed". progress: 0 to 100, or null while it is not known.
// - children: its buttons, when it failed.
import { formatFileSize } from "../../../utils/uploadOrderAsset";
import BoardIcon from "../orderboard/BoardIcon";
import "./OrderForms.css";

function describe({ status, percent, size }) {
  if (status === "queued") return "En espera";
  if (status === "done") return formatFileSize(size);
  if (percent === null) return "Subiendo…";
  return percent >= 100 ? "Guardando…" : `Subiendo · ${formatFileSize((size * percent) / 100)} de ${formatFileSize(size)}`;
}

export default function UploadProgress({ picture, name, size, status = "uploading", progress = null, error = "", children }) {
  const hasFailed = status === "failed";
  const isDone = status === "done";
  let percent = Number.isFinite(progress) ? Math.round(progress) : null;
  if (isDone) percent = 100;
  const isMoving = status === "uploading" && percent === null;
  return (
    <div className={`of-upload${isMoving ? " is-moving" : ""}`} data-status={status} aria-busy={!hasFailed && !isDone}>
      {!hasFailed && status !== "queued" && (
        <span
          className="of-upload__fill"
          role="progressbar"
          aria-label={`Progreso de ${name}`}
          aria-valuenow={percent ?? undefined}
          style={percent === null ? undefined : { transform: `scaleX(${percent / 100})` }}
        />
      )}
      {picture}
      <span className="of-upload__text">
        <b title={name}>{name}</b>
        <small role={hasFailed ? "alert" : undefined}>{error || describe({ status, percent, size })}</small>
      </span>
      {isDone && <strong role="status"><BoardIcon name="check" size={16} strokeWidth={3.2} />Listo</strong>}
      {status === "uploading" && percent !== null && <strong>{percent}%</strong>}
      {children}
    </div>
  );
}
