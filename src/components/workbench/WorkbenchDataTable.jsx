// List table of the workbench (ADR 0008): the same row, loading, empty and error behaviour in every section.
// columns: [{ id, header, render(row), className, hideBelow }]. `hideBelow` ("laptop" | "phone") drops what the detail
// already shows, so the table never needs horizontal scroll. With `onOpenRow` the whole row opens the detail; its
// buttons keep their own action.
import { getAvatarInitials } from "../../utils/avatar-initials";
import { WorkbenchOrderTableSkeleton, WorkbenchOrdersLoadError } from "./WorkbenchPrimitives";
import "./WorkbenchDataTable.css";

const cellClass = (...names) => names.filter(Boolean).join(" ");
const hideClass = ({ hideBelow }) => hideBelow && `wb-table__hide-${hideBelow}`;

// First column of most lists: who the row is about, with one quiet line below.
export function WorkbenchNameCell({ name, detail }) {
  return (
    <div className="ps-client-cell">
      <span className="acm-avatar acm-avatar-small" aria-hidden="true">{getAvatarInitials(name)}</span>
      <span className="ps-client-cell-main">
        <strong title={name}>{name}</strong>
        {detail && <small>{detail}</small>}
      </span>
    </div>
  );
}

export default function WorkbenchDataTable({
  columns,
  rows,
  getRowId = (row) => row.id,
  getRowLabel,
  onOpenRow,
  renderActions,
  loading = false,
  loadingLabel = "Cargando...",
  skeletonRows = 8,
  error = "",
  onRetry,
  emptyMessage = "No hay registros.",
  className = "",
}) {
  if (error) return <WorkbenchOrdersLoadError message={error} onRetry={onRetry} />;

  const columnCount = columns.length + (renderActions ? 1 : 0);
  const openFrom = (event, row) => {
    if (event.target?.closest?.("button, a, summary, [data-row-action]")) return;
    if (event.type === "keydown") {
      if (!["Enter", " "].includes(event.key)) return;
      event.preventDefault();
    }
    onOpenRow(row);
  };

  return (
    <div className="ps-panel">
      <div className="ps-table-wrap" aria-busy={loading}>
        <table className={cellClass("ps-table wb-table", className)}>
          <thead>
            <tr>
              {columns.map((column) => <th key={column.id} className={hideClass(column) || undefined}>{column.header}</th>)}
              {renderActions && <th>Acciones</th>}
            </tr>
          </thead>
          <tbody>
            {loading && <WorkbenchOrderTableSkeleton rows={skeletonRows} columns={columnCount} label={loadingLabel} />}
            {!loading && rows.length === 0 && <tr><td colSpan={columnCount} className="ps-table-empty">{emptyMessage}</td></tr>}
            {!loading && rows.map((row) => (
              <tr
                key={getRowId(row)}
                className={onOpenRow ? "row-hover ps-order-row" : "row-hover"}
                {...(onOpenRow ? {
                  tabIndex: 0,
                  "aria-label": getRowLabel?.(row),
                  onClick: (event) => openFrom(event, row),
                  onKeyDown: (event) => openFrom(event, row),
                } : {})}
              >
                {columns.map((column) => (
                  <td key={column.id} className={cellClass("td-pad", column.className, hideClass(column))}>{column.render(row)}</td>
                ))}
                {renderActions && (
                  <td className="td-pad td-actions" data-row-action>
                    <div className="table-actions">{renderActions(row)}</div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
