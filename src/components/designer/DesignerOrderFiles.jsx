// The design files of the open order: the ones it has, the ones on their way and where to add more. `files` comes from
// useDesignerFiles, which saves each one as soon as it is complete.
import { useState } from "react";
import { getFileModeError } from "../../utils/fileValidation";
import BoardNote from "../workbench/BoardNote";
import ConfirmWindow from "../workbench/ConfirmWindow";
import DropField from "../workbench/orderforms/DropField";
import UploadProgress from "../workbench/orderforms/UploadProgress";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import DesignerAssetReviewDrawer from "./DesignerAssetReviewDrawer";
import DesignerFileRow from "./DesignerFileRow";
import "./DesignerOrderFiles.css";

function UploadRow({ upload, onRetry, onDismiss }) {
  const { file, status, progress, error, preview } = upload;
  return (
    <li>
      <UploadProgress
        picture={preview ? <img className="of-upload__picture" src={preview.dataUrl} alt="" /> : <span className="of-upload__picture"><BoardIcon name="file" size={22} /></span>}
        name={file.name}
        size={file.size}
        status={status}
        progress={progress}
        error={error}
      >
        {status === "failed" && (
          <span className="of-upload__buttons">
            <button type="button" className="sp-soft" onClick={onDismiss}>Quitar</button>
            <button type="button" className="sp-save" onClick={onRetry}>Reintentar</button>
          </span>
        )}
      </UploadProgress>
    </li>
  );
}

export default function DesignerOrderFiles({ files, assignments, editable }) {
  const { items, team, uploads, suggestion } = files;
  const [viewed, setViewed] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [replaceError, setReplaceError] = useState("");

  const replace = (item, file) => {
    const problem = getFileModeError(file, "attachment");
    setReplaceError(problem || "");
    if (!problem) void files.replace(item, file);
  };
  const remove = async () => {
    await files.remove(removing);
    setRemoving(null);
  };

  const hasFiles = items.length + uploads.length > 0;

  return (
    <section className="sp-part" aria-label="Archivos de diseño">
      {editable && (
        <DropField
          kind="files"
          look={hasFiles ? "row" : "box"}
          title={hasFiles ? "Arrastra más archivos aquí" : ""}
          multiple
          wholeWindow
          onFiles={files.add}
        />
      )}
      {editable && team.status === "failed" && (
        <BoardNote action={{ label: "Reintentar", onClick: files.reloadTeam }}>No se pudieron cargar las áreas y sus responsables.</BoardNote>
      )}
      {uploads.length > 0 && (
        <ul className="of-uploads">
          {uploads.map((upload) => (
            <UploadRow key={upload.key} upload={upload} onRetry={() => files.retry(upload)} onDismiss={() => files.dismiss(upload.key)} />
          ))}
        </ul>
      )}
      {items.length > 0 && (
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
        </ul>
      )}
      {!hasFiles && !editable && <p className="bw-muted">Sin archivos.</p>}
      {suggestion && !files.isBusy && (
        <BoardNote tone="info" role="status" action={{ label: suggestion.label, onClick: files.applySuggestion }}>{suggestion.text}</BoardNote>
      )}
      {replaceError && <BoardNote>{replaceError}</BoardNote>}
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
    </section>
  );
}
