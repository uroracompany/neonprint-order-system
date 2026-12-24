// Where files are chosen, dropped or pasted, the same in every window: one click leaves the box ready for Ctrl + V, a double
// click (or one touch, or Enter) opens the files of the computer, and what is dragged over it lights it up.
// - kind: what it takes, from KINDS. look: "box", "row" for a low box, or "tile" for a plus beside other pictures.
// - wholeWindow: what is dropped or pasted anywhere in the window counts too.
// - chosen: draws what there is already; it gets the function that opens the files. Another file over it takes its place.
import { useRef, useState } from "react";
import FileUploadZone from "../../ui/FileUploadZone";
import BoardIcon from "../orderboard/BoardIcon";
import "./OrderForms.css";

const KINDS = {
  voucher: {
    mode: "image",
    icon: "image",
    iconSize: 52,
    label: "Subir el voucher",
    title: "Arrastra el voucher aquí",
    drop: "Suelta para subir el voucher",
    change: "Suelta para cambiar el voucher",
    touchTitle: "Agrega el voucher",
    touchHint: "Toca para elegirlo",
  },
  files: {
    mode: "attachment",
    icon: "upload",
    iconSize: 36,
    label: "Subir archivos",
    title: "Arrastra los archivos aquí",
    drop: "Suelta para subirlos",
    touchTitle: "Agrega los archivos",
    touchHint: "Toca para elegirlos",
    button: "Seleccionar archivos",
  },
  images: {
    mode: "image",
    icon: "image",
    iconSize: 36,
    label: "Agregar imágenes",
    title: "Arrastra imágenes aquí",
    drop: "Suelta para agregarlas",
    touchTitle: "Agrega las imágenes",
    touchHint: "Toca para elegirlas",
  },
};
const LOW_ICON_SIZE = 30;
// Without a mouse there is nothing to drag nor a Ctrl key to press.
const hasNoMouse = () => Boolean(window.matchMedia?.("(hover: none)").matches);

const Paste = () => <><kbd>Ctrl</kbd> + <kbd>V</kbd></>;

function Shortcuts({ low }) {
  return (
    <span className="of-keys">
      <span><span><kbd>1 clic</kbd> y <Paste /></span><span>para pegar</span></span>
      <span><span><kbd>Doble clic</kbd></span><span>{low ? "para buscar" : "para buscar en tu PC"}</span></span>
    </span>
  );
}

function DropBox({ words, low, title, isDragging, disabled, onChoose }) {
  const [isReady, setIsReady] = useState(false);
  const [isTouch] = useState(hasNoMouse);
  const pressRef = useRef("");

  let text = isTouch ? words.touchTitle : title || words.title;
  let hint = isTouch ? <small>{words.touchHint}</small> : <Shortcuts low={low} />;
  if (isDragging) {
    text = words.drop;
    hint = null;
  } else if (isReady && !isTouch) {
    text = "Lista para pegar";
    hint = <small>Ahora pulsa <Paste /></small>;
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
      <span className="of-drop__icon"><BoardIcon name={words.icon} size={low ? LOW_ICON_SIZE : words.iconSize} strokeWidth={2} /></span>
      <span className="of-drop__text" role="status"><b>{text}</b>{hint}</span>
      {words.button && !isDragging && (
        <button type="button" className="of-drop__button" disabled={disabled} onClick={onChoose}>{low ? "Seleccionar" : words.button}</button>
      )}
    </div>
  );
}

export default function DropField({ kind, look = "box", title = "", multiple = false, disabled = false, wholeWindow = false, chosen = null, onFiles }) {
  const words = KINDS[kind];
  const inputRef = useRef(null);
  const windowRef = useRef(null);
  const boxRef = useRef(null);
  const setInput = (input) => {
    inputRef.current = input;
    windowRef.current = input?.closest('[role="dialog"]') || null;
  };
  const choose = () => inputRef.current?.click();

  const renderContent = ({ isDragging }) => {
    if (chosen) {
      return (
        <div className="of-filled" ref={boxRef}>
          {chosen(choose)}
          {isDragging && <div className="of-over" role="status"><BoardIcon name={words.icon} size={LOW_ICON_SIZE} /><b>{words.change || words.drop}</b></div>}
        </div>
      );
    }
    if (look === "tile") {
      return (
        <button type="button" className={`of-tile${isDragging ? " is-dragging" : ""}`} aria-label={words.label} disabled={disabled} onClick={choose}>
          <BoardIcon name="plus" size={24} />
        </button>
      );
    }
    return <div ref={boxRef}><DropBox words={words} low={look === "row"} title={title} isDragging={isDragging} disabled={disabled} onChoose={choose} /></div>;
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
      pasteAnywhere={wholeWindow}
      aria-label={words.label}
      onFilesAccepted={onFiles}
    >
      {renderContent}
    </FileUploadZone>
  );
}
