// What takes the place of the numbers of a period while they are read, and when they could not be.
import BoardMessage from "../workbench/orderboard/BoardMessage";
import "../admin/AdminHome.css";
import "./Analytics.css";

export default function NumbersWait({ failed, onRetry }) {
  if (failed) return <BoardMessage icon="offline" tone="returned" title="No pudimos cargar los números" text="Revisa tu conexión a internet y vuelve a intentarlo." actions={[{ label: "Reintentar", onClick: onRetry }]} />;
  return (
    <div className="an-loading" role="status" aria-label="Cargando los números">
      <i className="ob-skeleton ah-blank" />
      <div className="ah-pair"><i className="ob-skeleton ah-blank" /><i className="ob-skeleton ah-blank" /></div>
    </div>
  );
}
