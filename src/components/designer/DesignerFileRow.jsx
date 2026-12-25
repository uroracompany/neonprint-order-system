// One design file: how it looks, its name, its area and who produces it. DesignerOrderFiles.jsx draws the list.
import { useRef } from "react";
import { getProductionAreaLabel } from "../../utils/constants";
import { getAreaOwner, getAreaProducers, describeMissingSettings } from "../../utils/designerFileSettings";
import { getAcceptForMode } from "../../utils/fileValidation";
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

function getStatus({ file, error, isSaving, isDirty, missing, canEdit }, team, editable) {
  if (error) return { text: error, tone: "error" };
  if (isSaving) return { text: "Guardando…" };
  if (!file.productionFile && editable) return { text: "No terminó de agregarse a la orden. Quítalo y súbelo otra vez.", tone: "error" };
  if (team.status !== "ready") return null;
  if (missing.length) return { text: `${describeMissingSettings(missing)}${isDirty ? " para guardarlo" : ""}`, tone: "missing" };
  if (!canEdit) return null;
  return { text: isDirty ? "Sin guardar" : "Guardado" };
}

export default function DesignerFileRow({ item, team, assignments, editable, thumbnail, onThumbnail, onView, onChange, onCommit, onDiscard, onReplace, onRemove }) {
  const inputRef = useRef(null);
  const { file, settings, missing, canEdit, canChange, isDirty, isSaving } = item;
  const owner = getAreaOwner(settings.area, team, assignments);
  const people = getAreaProducers(settings.area, team);
  const isKnownArea = team.areas.some((area) => area.code === settings.area);
  const isMissing = (field) => canEdit && missing.includes(field);
  const status = getStatus(item, team, editable);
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

  if (!editable) {
    const who = owner || people.find((person) => person.id === settings.responsible);
    return (
      <li className="df-row df-row--closed">
        <button type="button" className="df-thumb" aria-label={`Ver ${file.name}`} onClick={onView}>
          <DesignerFileThumb file={file} thumbnail={thumbnail} onGenerated={onThumbnail} />
        </button>
        <b>{settings.name || file.name}</b>
        <small><span>{[settings.area && getProductionAreaLabel(settings.area), who?.name].filter(Boolean).join(" · ") || size}</span></small>
        <button type="button" className="op-button is-soft" onClick={onView}>Ver</button>
      </li>
    );
  }

  return (
    <li className="df-row" aria-busy={isSaving || undefined}>
      <button type="button" className="df-thumb" aria-label={`Ver ${file.name}`} onClick={onView}>
        <DesignerFileThumb file={file} thumbnail={thumbnail} onGenerated={onThumbnail} />
      </button>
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
      <OrderMenu items={menu} name={file.name} onAction={(action) => actions[action.key]()} />
      <small data-tone={status?.tone} role={status?.tone === "error" ? "alert" : undefined}>
        {status && <span>{status.text}</span>}
        <span title={file.name}>{[file.name, size].filter(Boolean).join(" · ")}</span>
      </small>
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
