// The design files of the open order: the ones it has, the ones on their way and where to add more. `files` comes from
// useDesignerFiles, which saves each one as soon as it is complete.
import { useCallback, useRef, useState } from "react";
import { getFileModeError } from "../../utils/fileValidation";
import BoardNote from "../workbench/BoardNote";
import ConfirmWindow from "../workbench/ConfirmWindow";
import DropField from "../workbench/orderforms/DropField";
import OrderPanelPart from "../workbench/orderpanel/OrderPanelPart";
import DesignerAssetReviewDrawer from "./DesignerAssetReviewDrawer";
import DesignerFileRow from "./DesignerFileRow";
import "./DesignerOrderFiles.css";

function UploadRow({ upload, onRetry, onDismiss }) {
  const { file, status, progress, error, preview } = upload;
  const hasFailed = status === "failed";
  let text = status === "queued" ? "En espera" : "Subiendo…";
  if (status === "uploading" && Number.isFinite(progress)) text = `Subiendo ${progress}%`;
  return (
    <li className="df-row df-row--upload" data-status={status} aria-busy={!hasFailed}>
      <span className="df-thumb">
        <span className="designer-file-thumbnail">{preview && <img src={preview.dataUrl} alt="" />}</span>
      </span>
      <span className="df-upload">
        <b title={file.name}>{file.name}</b>
        <small role={hasFailed ? "alert" : "status"}>{error || text}</small>
        {!hasFailed && <progress aria-label={`Progreso de ${file.name}`} max={100} value={Number.isFinite(progress) ? progress : undefined} />}
      </span>
      {hasFailed && (
        <span className="df-buttons">
          <button type="button" className="sp-soft" onClick={onDismiss}>Quitar</button>
          <button type="button" className="sp-save" onClick={onRetry}>Reintentar</button>
        </span>
      )}
    </li>
  );
}

export default function DesignerOrderFiles({ files, assignments, editable, pasteAnywhere, partRef }) {
  const { items, team, uploads, suggestion } = files;
  const [viewed, setViewed] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [replaceError, setReplaceError] = useState("");
  // A file can be dropped anywhere in the window of the order.
  const windowRef = useRef(null);
  const setPart = useCallback((element) => {
    windowRef.current = element?.closest('[role="dialog"]') || element;
    if (partRef) partRef.current = element;
  }, [partRef]);

  const replace = (item, file) => {
    const problem = getFileModeError(file, "attachment");
    setReplaceError(problem || "");
    if (!problem) void files.replace(item, file);
  };
  const remove = async () => {
    await files.remove(removing);
    setRemoving(null);
  };

  const ready = items.filter((item) => !item.missing.length).length;
  let summary = `${ready} de ${items.length} ${items.length === 1 ? "listo" : "listos"}`;
  if (team.status !== "ready") summary = "";
  if (files.isBusy) summary = "Guardando…";
  const hasFiles = items.length + uploads.length > 0;

  return (
    <OrderPanelPart ref={setPart} title="Archivos" aside={hasFiles && <small role="status">{summary}</small>}>
      {editable && team.status === "failed" && (
        <BoardNote action={{ label: "Reintentar", onClick: files.reloadTeam }}>No se pudieron cargar las áreas y sus responsables.</BoardNote>
      )}
      {hasFiles && (
        <ul className="df-list">
          {items.map((item) => (
            <DesignerFileRow
              key={item.key}
              item={item}
              team={team}
              assignments={assignments}
              editable={editable}
              thumbnail={files.getThumbnail(item.file.orderFile?.id)}
              onThumbnail={files.addGeneratedThumbnail}
              onView={() => setViewed({ url: item.file.url, name: item.file.name, centered: true })}
              onChange={(field, value) => files.change(item, field, value)}
              onCommit={() => files.commit(item)}
              onDiscard={() => files.discard(item)}
              onReplace={(file) => replace(item, file)}
              onRemove={() => setRemoving(item)}
            />
          ))}
          {uploads.map((upload) => (
            <UploadRow key={upload.key} upload={upload} onRetry={() => files.retry(upload)} onDismiss={() => files.dismiss(upload.key)} />
          ))}
        </ul>
      )}
      {!hasFiles && !editable && <p className="bw-muted">Sin archivos.</p>}
      {suggestion && !files.isBusy && (
        <BoardNote tone="info" role="status" action={{ label: suggestion.label, onClick: files.applySuggestion }}>{suggestion.text}</BoardNote>
      )}
      {replaceError && <BoardNote>{replaceError}</BoardNote>}
      {editable && (
        <DropField
          multiple
          label={hasFiles ? "Agregar más archivos" : "Arrastra o elige los archivos"}
          hint="También puedes soltarlos en cualquier parte de esta ventana"
          scopeRef={windowRef}
          pasteAnywhere={pasteAnywhere}
          onFiles={files.add}
        />
      )}
      {viewed && <DesignerAssetReviewDrawer key={viewed.url} asset={viewed} centered onClose={() => setViewed(null)} />}
      {removing && (
        <ConfirmWindow
          title="Quitar archivo"
          hint="Se borra de la orden. No se puede deshacer."
          confirmLabel="Quitar archivo"
          busyLabel="Quitando…"
          danger
          busy={removing.key in files.savingKeys}
          onConfirm={remove}
          onClose={() => setRemoving(null)}
        >
          <p>{removing.settings.name || removing.file.name}</p>
        </ConfirmWindow>
      )}
    </OrderPanelPart>
  );
}
