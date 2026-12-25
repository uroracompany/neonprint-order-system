// One design file, in a card of its own: its preview in a frame, which file it is and how it goes, and below its name, its
// area and who produces it. DesignerOrderFiles.jsx draws the list.
import { useRef } from "react";
import { getProductionAreaLabel } from "../../utils/constants";
import { getAreaOwner, getAreaProducers, describeMissingSettings } from "../../utils/designerFileSettings";
import { getAcceptForMode, getFileExtension } from "../../utils/fileValidation";
import { formatFileSize } from "../../utils/uploadOrderAsset";
import { OrderMenu } from "../workbench/orderboard/OrderActions";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import DesignerFileThumb from "./DesignerFileThumb";

function Choice({ label, value, isMissing, disabled, options, onChange }) {
  return (
    <span className="bw-select">
      <select className={`bw-input${isMissing ? " is-missing" : ""}`} aria-label={label} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <BoardIcon name="chevron" size={16} />
    </span>
  );
}

// The look of the file in its frame; pressing it opens the file.
function Preview({ file, thumbnail, onGenerated, onView }) {
  return (
    <button type="button" className="df-preview" aria-label={`Ver ${file.name}`} title="Ver archivo" onClick={onView}>
      <DesignerFileThumb file={file} thumbnail={thumbnail} onGenerated={onGenerated} />
      <i><BoardIcon name="eye" size={14} strokeWidth={2.2} /></i>
    </button>
  );
}

const STATUS_ICONS = {
  done: <BoardIcon name="check" size={10} strokeWidth={4} />,
  error: <BoardIcon name="alert" size={14} strokeWidth={2.4} />,
};

function getStatus({ file, error, isSaving, isDirty, missing, canEdit }, team, editable) {
  if (error) return { text: error, tone: "error" };
  if (isSaving) return { text: "Guardando…" };
  if (!file.productionFile && editable) return { text: "No terminó de agregarse a la orden. Quítalo y súbelo otra vez.", tone: "error" };
  if (team.status !== "ready") return null;
  if (missing.length) return { text: `${describeMissingSettings(missing)}${isDirty ? " para guardarlo" : ""}`, tone: "missing" };
  if (!canEdit) return null;
  return isDirty ? { text: "Sin guardar" } : { text: "Guardado", tone: "done" };
}

export default function DesignerFileRow({ item, team, assignments, editable, thumbnail, onThumbnail, onView, onChange, onCommit, onDiscard, onReplace, onRemove }) {
  const inputRef = useRef(null);
  const { file, settings, missing, canEdit, canChange, isDirty, isSaving } = item;
  const owner = getAreaOwner(settings.area, team, assignments);
  const people = getAreaProducers(settings.area, team);
  const isKnownArea = team.areas.some((area) => area.code === settings.area);
  const isMissing = (field) => canEdit && missing.includes(field);
  const status = getStatus(item, team, editable);
  const type = getFileExtension(file.name).toUpperCase();
  const size = file.orderFile?.size_bytes ? formatFileSize(file.orderFile.size_bytes) : "";

  const actions = {
    view: onView,
    replace: () => inputRef.current?.click(),
    discard: onDiscard,
    remove: onRemove,
  };
  const menu = [
    { key: "view", label: "Ver archivo", icon: "eye" },
    ...(canChange && file.productionFile ? [{ key: "replace", label: "Reemplazar", icon: "refresh" }] : []),
    ...(isDirty ? [{ key: "discard", label: "Deshacer lo escrito", icon: "back" }] : []),
    ...(canChange ? [{ key: "remove", label: "Quitar", icon: "cancel", danger: true }] : []),
  ];

  const preview = <Preview file={file} thumbnail={thumbnail} onGenerated={onThumbnail} onView={onView} />;

  if (!editable) {
    const who = owner || people.find((person) => person.id === settings.responsible);
    return (
      <li className="df-file df-file--closed">
        {preview}
        <div className="df-head">
          <div>
            <b title={file.name}>{settings.name || file.name}</b>
            <small>
              {type && <span className="df-type">{type}</span>}
              <span>{[settings.area && getProductionAreaLabel(settings.area), who?.name].filter(Boolean).join(" · ") || size}</span>
            </small>
          </div>
          <button type="button" className="op-button" onClick={onView}>Ver</button>
        </div>
      </li>
    );
  }

  return (
    <li className="df-file" aria-busy={isSaving || undefined}>
      {preview}
      <div className="df-head">
        <div>
          <b title={file.name}>{file.name}</b>
          <small>
            {type && <span className="df-type">{type}</span>}
            {size && <span>{size}</span>}
            {status && (
              <span className="df-status" data-state={status.tone} role={status.tone === "error" ? "alert" : undefined}>
                <i>{STATUS_ICONS[status.tone]}</i>
                {status.text}
              </span>
            )}
          </small>
        </div>
        <OrderMenu items={menu} name={file.name} onAction={(action) => actions[action.key]()} />
      </div>
      <div className="df-fields">
        <input
          className={`bw-input df-name${isMissing("name") ? " is-missing" : ""}`}
          aria-label={`Nombre de ${file.name}`}
          placeholder="Ponle un nombre"
          maxLength={200}
          value={settings.name}
          disabled={!canEdit}
          onChange={(event) => onChange("name", event.target.value)}
          onBlur={onCommit}
          onKeyDown={(event) => { if (event.key === "Enter") onCommit(); }}
        />
        <Choice
          label={`Área de producción de ${file.name}`}
          value={settings.area}
          isMissing={isMissing("area")}
          disabled={!canEdit}
          options={[
            { value: "", label: "Elegir área" },
            ...(settings.area && !isKnownArea ? [{ value: settings.area, label: getProductionAreaLabel(settings.area) }] : []),
            ...team.areas.map((area) => ({ value: area.code, label: area.label })),
          ]}
          onChange={(value) => onChange("area", value)}
        />
        <Choice
          label={`Responsable de ${file.name}`}
          value={owner?.id || settings.responsible}
          isMissing={Boolean(settings.area) && isMissing("responsible")}
          // An area has one person in the whole order; it changes from Producción.
          disabled={!canEdit || !settings.area || Boolean(owner)}
          options={[
            { value: "", label: settings.area && canEdit && !people.length ? "Nadie en el área" : "Responsable" },
            ...people.map((person) => ({ value: person.id, label: person.name || person.email })),
          ]}
          onChange={(value) => onChange("responsible", value)}
        />
      </div>
      {canChange && (
        <input
          ref={inputRef}
          type="file"
          hidden
          accept={getAcceptForMode("attachment")}
          aria-label={`Reemplazar ${file.name}`}
          onChange={(event) => {
            const [replacement] = event.target.files;
            event.target.value = "";
            if (replacement) onReplace(replacement);
          }}
        />
      )}
    </li>
  );
}
