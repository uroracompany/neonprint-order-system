// Short confirmation with one optional button: top right on a computer, at the bottom on a phone. `aside` keeps it over the buttons of an open side panel on a phone.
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
    </div>
  );
}
