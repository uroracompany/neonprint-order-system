// Short confirmation with one optional button, and one to close it when it stays (useToast): top right on a computer, at the bottom on a phone. `aside` keeps it over the button of an open order on a phone.
import BoardIcon from "./orderboard/BoardIcon";
import "./BoardToast.css";

export default function BoardToast({ toast, aside = false }) {
  if (!toast) return null;
  const isError = toast.type === "error";
  return (
    <div className={`bt${aside ? " bt--aside" : ""}`} role={isError ? "alert" : "status"}>
      <span className={`bt__icon${isError ? " is-error" : ""}`}>
        <BoardIcon name={isError ? "close" : "check"} size={16} strokeWidth={3.2} />
      </span>
      <span className="bt__message">{toast.message}</span>
      {toast.action && <button type="button" onClick={toast.action.onClick}>{toast.action.label}</button>}
      {toast.close && <button type="button" className="bt__close" aria-label="Cerrar el aviso" onClick={toast.close}><BoardIcon name="close" size={16} strokeWidth={2.6} /></button>}
    </div>
  );
}
