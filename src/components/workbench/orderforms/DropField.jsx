// Where files are chosen, dropped or pasted, the same in every window: one click leaves the box ready for Ctrl + V, a double
// click (or one touch, or Enter) opens the files of the computer, and what is dragged over it lights it up.
// - kind: what it takes, from KINDS. low: in one line, when there are files already.
// - wholeWindow: what is dropped or pasted anywhere in the window counts too. On a page, a part marked with data-drop-scope is
//   the window for what is dropped, and the whole page for what is pasted; `takesPaste` says which field of the page gets it.
// - chosen: draws what there is already; it gets the function that opens the files. Another file over it takes its place.
// - pickerRef: gets the input that opens the files, for a button that is outside.
import { useRef, useState } from "react";
import FileUploadZone from "../../ui/FileUploadZone";
import EmptyArt from "../EmptyArt";
import BoardIcon from "../orderboard/BoardIcon";
import "./OrderForms.css";

const KINDS = {
  voucher: {
    mode: "image",
    icon: "receipt",
    label: "Subir el voucher",
    title: "Arrastra o pega el voucher",
    hint: "o haz doble clic para buscarlo en tu PC",
    drop: "Suelta para subir el voucher",
    change: "Suelta para cambiar el voucher",
    touchTitle: "Agrega el voucher",
    touchHint: "Toca para elegirlo",
  },
  receipt: {
    mode: "image",
    icon: "receipt",
    label: "Subir el comprobante",
    title: "Arrastra o pega la foto del comprobante",
    hint: "o haz doble clic para buscarla en tu PC",
    drop: "Suelta para subir el comprobante",
    change: "Suelta para cambiar el comprobante",
    touchTitle: "Agrega la foto del comprobante",
    touchHint: "Toca para elegirla",
  },
  official: {
    mode: "image",
    icon: "receipt",
    label: "Subir la factura oficial",
    title: "Arrastra o pega la foto de la factura",
    hint: "o haz doble clic para buscarla en tu PC",
    drop: "Suelta para subir la factura",
    change: "Suelta para cambiar la factura",
    touchTitle: "Agrega la foto de la factura",
    touchHint: "Toca para elegirla",
  },
  // These two are drawn by their `chosen`: a button beside what there is.
  photos: { mode: "image", icon: "image", label: "Agregar fotos", drop: "Suelta para agregar la foto" },
  evidence: { mode: "attachment", icon: "image", label: "Agregar foto o archivo", drop: "Suelta para agregarlo" },
  file: {
    mode: "attachment",
    icon: "upload",
    label: "Subir el archivo",
    title: "Arrastra el archivo aquí",
    hint: "o haz clic y pega con Ctrl + V",
    drop: "Suelta para subir el archivo",
    change: "Suelta para cambiar el archivo",
    touchTitle: "Agrega el archivo",
    touchHint: "Toca para elegirlo",
  },
  files: {
    mode: "attachment",
    icon: "upload",
    label: "Subir archivos",
    title: "Arrastra los archivos aquí",
    // On a page, what is pasted without a click may be for another field.
    hint: "o haz clic y pega con Ctrl + V",
    drop: "Suelta para subirlos",
    touchTitle: "Agrega los archivos",
    touchHint: "Toca para elegirlos",
    button: "Seleccionar archivos",
  },
};
const ICON_SIZE = 22;
// Without a mouse there is nothing to drag nor a Ctrl key to press.
const hasNoMouse = () => Boolean(window.matchMedia?.("(hover: none)").matches);

function DropBox({ words, low, isDragging, disabled, onChoose }) {
  const [isReady, setIsReady] = useState(false);
  const [isTouch] = useState(hasNoMouse);
  const pressRef = useRef("");

  let text = isTouch ? words.touchTitle : words.title;
  let hint = isTouch ? words.touchHint : words.hint;
  if (isDragging) {
    text = words.drop;
    hint = "";
  } else if (isReady && !isTouch) {
    text = "Ahora pulsa Ctrl + V";
    hint = "o haz doble clic para buscar en tu PC";
  }

  const onClick = (event) => {
    const byTouch = isTouch || pressRef.current === "touch";
    // `detail` is 0 when it was the keyboard or a screen reader.
    if (event.detail === 0 || byTouch) onChoose();
    else event.currentTarget.focus({ preventScroll: true });
  };

  return (
    <div className={`of-drop${low ? " of-drop--low" : ""}${isDragging ? " is-dragging" : ""}${isReady ? " is-ready" : ""}`} data-disabled={disabled || undefined}>
      <button
        type="button"
        className="of-drop__area"
        aria-label={words.label}
        disabled={disabled}
        onPointerDown={(event) => { pressRef.current = event.pointerType; }}
        onClick={onClick}
        onDoubleClick={onChoose}
        onFocus={() => setIsReady(true)}
        onBlur={() => setIsReady(false)}
      />
      {low ? <span className="of-drop__icon"><BoardIcon name={words.icon} size={ICON_SIZE} strokeWidth={2} /></span> : <EmptyArt icon={words.icon} />}
      <span className="of-drop__text" role="status"><b>{text}</b>{hint && <small>{hint}</small>}</span>
      {words.button && !isDragging && (
        <button type="button" className="of-drop__button" disabled={disabled} onClick={onChoose}>{words.button}</button>
      )}
    </div>
  );
}

export default function DropField({ kind, low = false, multiple = false, disabled = false, wholeWindow = false, takesPaste = wholeWindow, chosen = null, pickerRef = null, onFiles }) {
  const words = KINDS[kind];
  const inputRef = useRef(null);
  const windowRef = useRef(null);
  const boxRef = useRef(null);
  const setInput = (input) => {
    inputRef.current = input;
    if (pickerRef) pickerRef.current = input;
    windowRef.current = input?.closest('[data-drop-scope], [role="dialog"]') || null;
  };
  const choose = () => inputRef.current?.click();

  const renderContent = ({ isDragging }) => {
    if (chosen) {
      return (
        <div className="of-filled" ref={boxRef}>
          {chosen(choose)}
          {isDragging && <div className="of-over" role="status"><BoardIcon name={words.icon} size={ICON_SIZE} /><b>{words.change || words.drop}</b></div>}
        </div>
      );
    }
    return <div ref={boxRef}><DropBox words={words} low={low} isDragging={isDragging} disabled={disabled} onChoose={choose} /></div>;
  };

  return (
    <FileUploadZone
      variant="plain"
      mode={words.mode}
      multiple={multiple}
      replaceMode={!multiple}
      disabled={disabled}
      inputRef={setInput}
      dropScopeRef={wholeWindow ? windowRef : undefined}
      // What is dragged over the rest of the window shows where it will go.
      onScopeDragChange={(isOver) => { if (isOver) boxRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }); }}
      pasteAnywhere={takesPaste}
      aria-label={words.label}
      onFilesAccepted={onFiles}
    >
      {renderContent}
    </FileUploadZone>
  );
}
