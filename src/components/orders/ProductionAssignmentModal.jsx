// Sends an order to Producción with one responsible per area; an area with a leader is always received by them (ADR 0010). `filesPending`: the order is open but its files are still
// on their way. `unclassifiedHelp` tells who can complete a file without area, for those who cannot do it themselves.
import { useEffect, useMemo, useState } from "react";
import { loadActiveProducers, loadProductionAreaOptions } from "../../utils/productionAssignmentOptions";
import { getOrderStage } from "../../utils/orderStage";
import { getParticipatingProductionAreaCodes, getProductionFiles, hasUnclassifiedProductionFiles } from "../../utils/production";
import { getPreselectedAssignments } from "../../utils/productionAssignmentPreselection";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import { PersonLabel } from "../workbench/PersonOption";
import OrderSummaryRow from "./OrderSummaryRow";

export default function ProductionAssignmentModal({
  open,
  onClose,
  onConfirm,
  order,
  loading,
  title = "Enviar a Producción",
  filesPending = false,
  unclassifiedHelp = "Clasifica todos los archivos antes de continuar.",
}) {
  const [areas, setAreas] = useState([]);
  const [users, setUsers] = useState([]);
  const [assignments, setAssignments] = useState({});
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [error, setError] = useState("");
  const productionFiles = useMemo(() => getProductionFiles(order), [order]);
  // Responsible already chosen per area while configuring the files (designer step).
  const knownOwnersKey = useMemo(() => JSON.stringify(
    (Array.isArray(order?.order_production_assignments) ? order.order_production_assignments : [])
      .filter((item) => item?.production_area_code && item?.assigned_to)
      .map((item) => [item.production_area_code, item.assigned_to])
      .sort(),
  ), [order?.order_production_assignments]);
  const participating = useMemo(() => getParticipatingProductionAreaCodes(productionFiles), [productionFiles]);
  const unclassified = useMemo(() => hasUnclassifiedProductionFiles(productionFiles), [productionFiles]);

  useEffect(() => {
    if (!open || filesPending) return;
    let active = true;
    setAssignments({}); setError(""); setLoadingOptions(true);
    (async () => {
      try {
        const source = await loadProductionAreaOptions();
        const nextAreas = source.filter((item) => participating.includes(item.code));
        const roles = [...new Set(nextAreas.map((item) => item.role).filter(Boolean))];
        const nextUsers = await loadActiveProducers(roles);
        if (!active) return;
        setAreas(nextAreas); setUsers(nextUsers);
        setAssignments(getPreselectedAssignments(nextAreas, nextUsers, Object.fromEntries(JSON.parse(knownOwnersKey))));
        if (unclassified) setError(unclassifiedHelp);
        else if (!nextAreas.length) setError("La orden no tiene archivos clasificados para producción.");
      } catch {
        if (active) {
          setAreas([]); setUsers([]);
          setError("No se pudieron cargar las áreas y sus responsables. Cierra y vuelve a intentarlo.");
        }
      } finally {
        if (active) setLoadingOptions(false);
      }
    })();
    return () => { active = false; };
  }, [open, filesPending, participating, unclassified, unclassifiedHelp, knownOwnersKey]);

  if (!open || !order) return null;
  const waiting = filesPending || loadingOptions;
  const ready = areas.length > 0 && !unclassified && areas.every((area) => assignments[area.code]);

  return (
    <BoardWindow
      title={title}
      description={areas.length > 0 && !unclassified ? "Elige quién produce cada parte." : undefined}
      stage={getOrderStage(order.status).stage}
      onTop
      busy={loading}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          <button type="button" className="bw-button bw-button--soft" disabled={loading} onClick={onClose}>Volver</button>
          <button type="button" className="bw-button" disabled={!ready || loading || waiting} onClick={() => onConfirm(assignments)}>
            {loading ? "Enviando…" : title}
          </button>
        </div>
      )}
    >
      <OrderSummaryRow order={order} />
      {waiting && <p className="bw-muted" role="status">Cargando responsables…</p>}
      {!waiting && areas.length > 0 && (
        <div className="bw-rows">
          {areas.map((area) => {
            const options = users.filter((user) => user.role === area.role);
            const leader = options.find((user) => user.id === area.leaderId);
            const Row = leader ? "div" : "label";
            const count = productionFiles.filter((file) => file.production_area_code === area.code).length;
            return (
              <Row className="bw-row" key={area.code}>
                <span>
                  <b>{area.label}</b>
                  <small>{count} archivo{count === 1 ? "" : "s"}</small>
                </span>
                {leader && <span className="bw-row__person"><PersonLabel name={leader.name || leader.email} detail={`Líder de ${area.label}`} /></span>}
                {!leader && <span className="bw-select">
                  <select
                    className="bw-input"
                    value={assignments[area.code] || ""}
                    onChange={(event) => setAssignments((current) => ({ ...current, [area.code]: event.target.value }))}
                    disabled={loading || !options.length}
                  >
                    <option value="">Elegir persona</option>
                    {options.map((item) => <option key={item.id} value={item.id}>{item.name || item.email}</option>)}
                  </select>
                  <BoardIcon name="chevron" />
                </span>}
                {!options.length && <small className="is-error">No hay usuarios activos para esta área.</small>}
              </Row>
            );
          })}
        </div>
      )}
      {!waiting && error && <BoardNote>{error}</BoardNote>}
    </BoardWindow>
  );
}
