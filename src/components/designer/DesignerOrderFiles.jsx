// The design files of the open order: the ones it has, the ones on their way and where to add more. `files` comes from
// useDesignerFiles, which saves each one as soon as it is complete.
import { useState } from "react";
import { describeFilesReady } from "../../utils/designerOrderView";
import { getFileModeError, shortenFileName } from "../../utils/fileValidation";
import BoardNote from "../workbench/BoardNote";
import ConfirmWindow from "../workbench/ConfirmWindow";
import DropField from "../workbench/orderforms/DropField";
import ReasonWindow from "../workbench/orderforms/ReasonWindow";
import UploadProgress from "../workbench/orderforms/UploadProgress";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import OrderEmpty from "../workbench/orderpage/OrderEmpty";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import DesignerAssetReviewDrawer from "./DesignerAssetReviewDrawer";
import DesignerFileRow from "./DesignerFileRow";
import "./DesignerOrderFiles.css";

const ANSWERS = ["El archivo está bien, se hace así", "Ya lo hablé con ustedes"];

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
            <button type="button" className="of-soft" onClick={onDismiss}>Quitar</button>
            <button type="button" className="of-soft is-main" onClick={onRetry}>Reintentar</button>
          </span>
        )}
      </UploadProgress>
    </li>
  );
}

// `order`: the one of the files, for the answer to Producción. `readiness`: { total, ready }, for the title. `takesPaste`: what is pasted in the page is for the files.
export default function DesignerOrderFiles({ order, files, assignments, editable, readiness, takesPaste = true, partRef }) {
  const { items, team, uploads, suggestion } = files;
  const [viewed, setViewed] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [answering, setAnswering] = useState(null);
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
  const answer = async (text) => {
    await files.answer(answering, text);
    setAnswering(null);
  };

  return (
    <OrderPageCard ref={partRef} title="Archivos" className="op-wide" aside={<small>{describeFilesReady(readiness)}</small>}>
      {editable && (
        <DropField
          kind="files"
          low
          multiple
          wholeWindow
          takesPaste={takesPaste}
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
        <ul className="op-files">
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
              onAnswer={() => setAnswering(item)}
              onViewProblem={({ url, name }) => setViewed({ url, name, centered: true })}
            />
          ))}
        </ul>
      )}
      {!items.length && !editable && <OrderEmpty icon="file" title="Sin archivos" wide />}
      {suggestion && !files.isBusy && (
        <BoardNote tone="info" role="status" action={{ label: suggestion.label, onClick: files.applySuggestion }}>{suggestion.text}</BoardNote>
      )}
      {replaceError && <BoardNote>{replaceError}</BoardNote>}
      {viewed && <DesignerAssetReviewDrawer key={viewed.url} asset={viewed} centered onClose={() => setViewed(null)} />}
      {answering && (
        <ReasonWindow
          order={order}
          title="Responder a Producción"
          question={`Sobre ${shortenFileName(answering.settings.name || answering.file.name)}, dijeron: ${answering.problem}`}
          reasons={ANSWERS}
          placeholder="Escribe la respuesta"
          hint="Le llega a quien lo hace, y el archivo vuelve a Por hacer."
          confirmLabel="Responder"
          busyLabel="Enviando…"
          onTop
          busy={answering.key in files.savingKeys}
          onClose={() => setAnswering(null)}
          onConfirm={answer}
        />
      )}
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
          <p title={removing.file.name}>{shortenFileName(removing.settings.name || removing.file.name)}</p>
        </ConfirmWindow>
      )}
    </OrderPageCard>
  );
}
