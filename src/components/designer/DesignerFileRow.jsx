// One design file: the shared card, with how it goes and, below, its name, its area, what it is made with and who produces it.
// DesignerOrderFiles.jsx draws the list.
import { useRef } from "react";
import { getPrintTypes } from "../../utils/constants";
import { getAreaProducers, getAreaReceiver, describeMissingSettings } from "../../utils/designerFileSettings";
import { getReceiverLabel } from "../../utils/productionAssignmentPreselection";
import { describeWorkPlace } from "../../utils/productionWork";
import { getAcceptForMode } from "../../utils/fileValidation";
import { formatFileSize } from "../../utils/uploadOrderAsset";
import { OrderMenu } from "../workbench/orderboard/OrderActions";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import BoardNote from "../workbench/BoardNote";
import { PersonLabel } from "../workbench/PersonOption";
import Segments from "../workbench/Segments";
import OrderFileCard from "../workbench/orderpage/OrderFileCard";
import OrderFileThumbnail from "../orders/OrderFileThumbnail";
import "../requests/requests.css";
import DesignerFileThumb from "./DesignerFileThumb";

// Who receives it: a name when there is nothing to choose, or the people of the area.
function Responsible({ label, person, leaderId, value, people, disabled, onChange }) {
  if (person) return <span className="df-person"><PersonLabel name={person.name || person.email} /></span>;
  return (
    <span className="bw-select">
      <select className="bw-input" aria-label={label} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        <option value="">{people.length || disabled ? "Elegir persona" : "Nadie en el área"}</option>
        {people.map((option) => <option key={option.id} value={option.id}>{getReceiverLabel(option, leaderId)}</option>)}
      </select>
      <BoardIcon name="chevron" size={16} />
    </span>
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

export default function DesignerFileRow({ item, team, assignments, editable, thumbnail, onThumbnail, onView, onChange, onCommit, onDiscard, onReplace, onRemove, onAnswer, onViewProblem }) {
  const inputRef = useRef(null);
  const { file, settings, missing, canEdit, canChange, isDirty, isSaving } = item;
  const area = team.areas.find((option) => option.code === settings.area);
  const people = getAreaProducers(settings.area, team);
  const types = getPrintTypes(settings.area);
  // Nothing to choose: only one person works there, or somebody already has it in a printer.
  const isPlaced = Boolean(file.productionFile?.printer_id || file.productionFile?.machine_started_at) && file.productionFile.production_area_code === settings.area;
  const receiver = people.length === 1 ? people[0] : isPlaced && getAreaReceiver(settings.area, team, assignments);
  const responsible = people.find((person) => person.id === settings.responsible) || null;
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

  const card = {
    fileName: file.name,
    picture: <DesignerFileThumb file={file} thumbnail={thumbnail} onGenerated={onThumbnail} />,
    onView,
  };
  // Another file, or another area, is already an answer.
  const problem = item.problem && (
    <BoardNote action={editable ? { label: "Responder", onClick: onAnswer, disabled: isSaving } : null}>
      <b>Producción lo devolvió: {item.problem}</b>{editable && canChange && <><br />Reemplázalo, cambia su área o responde.</>}
      {item.problemFiles.length > 0 && (
        <span className="rq-photos">
          {item.problemFiles.map((shown) => (
            <button key={shown.id} type="button" className="rq-shown" aria-label={`Ver ${shown.name}`} onClick={() => onViewProblem(shown)}><OrderFileThumbnail className="rq-photo" url={shown.url} name={shown.name} /></button>
          ))}
        </span>
      )}
    </BoardNote>
  );

  if (!editable) {
    const where = settings.area && describeWorkPlace({ production_area_code: settings.area, print_type: settings.type });
    const place = [where, (responsible || receiver)?.name].filter(Boolean).join(" · ");
    return (
      <OrderFileCard
        {...card}
        name={settings.name || file.name}
        details={<span>{place || size}</span>}
        aside={<button type="button" className="op-button" onClick={onView}>Ver</button>}
        hasEye={false}
        note={problem}
      />
    );
  }

  return (
    <OrderFileCard
      {...card}
      busy={isSaving}
      note={problem}
      details={(
        <>
          {size && <span>{size}</span>}
          {status && (
            <span className="df-status" data-state={status.tone} role={status.tone === "error" ? "alert" : undefined}>
              <i>{STATUS_ICONS[status.tone]}</i>
              {status.text}
            </span>
          )}
          {item.error && isDirty && !missing.length && <button type="button" className="of-soft is-main df-retry" onClick={onCommit}>Reintentar</button>}
        </>
      )}
      aside={<OrderMenu items={menu} name={file.name} onAction={(action) => actions[action.key]()} />}
    >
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
        <div className={`df-field${isMissing("area") ? " is-missing" : ""}`}>
          <small>Área</small>
          <Segments
            label={`Área de producción de ${file.name}`}
            value={settings.area}
            disabled={!canEdit}
            options={team.areas.map((option) => ({ value: option.code, label: option.label }))}
            onChange={(value) => onChange("area", value)}
          />
        </div>
        {types.length > 0 && (
          <div className={`df-field${isMissing("type") ? " is-missing" : ""}`}>
            <small>Tipo</small>
            <Segments
              label={`Tipo de ${file.name}`}
              value={settings.type}
              disabled={!canEdit}
              options={types.map((type) => ({ value: type.code, label: type.shortLabel, icon: type.code }))}
              onChange={(value) => onChange("type", value)}
            />
          </div>
        )}
        {settings.area && (
          <div className={`df-field${isMissing("responsible") ? " is-missing" : ""}`}>
            <small>Lo recibe</small>
            <Responsible
              label={`Responsable de ${file.name}`}
              person={receiver && receiver.id === settings.responsible ? receiver : null}
              leaderId={area?.leaderId}
              value={settings.responsible}
              people={people}
              disabled={!canEdit}
              onChange={(value) => onChange("responsible", value)}
            />
          </div>
        )}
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
    </OrderFileCard>
  );
}
