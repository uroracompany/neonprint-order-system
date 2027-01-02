// "Cambiar quién la hace": who makes each part of an order that is in Producción, one person for each area (ADR 0010). Mount it to
// open it; onConfirm({ [areaCode]: personId }).
import { useMemo, useState } from "react";
import { useProductionTeam } from "../../hooks/useProductionTeam";
import { getAreaProducers } from "../../utils/designerFileSettings";
import { getOrderStage } from "../../utils/orderStage";
import { getProductionFiles } from "../../utils/production";
import { getPreselectedAssignments, getReceiverLabel } from "../../utils/productionAssignmentPreselection";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import OrderSummaryRow from "./OrderSummaryRow";

const TITLE = "Cambiar quién la hace";

export default function ProductionAssignmentModal({ order, busy = false, onClose, onConfirm }) {
  const { team, reload } = useProductionTeam(order.designer_id);
  const [chosen, setChosen] = useState({});
  const files = useMemo(() => getProductionFiles(order), [order]);
  const areas = team.areas.filter((area) => files.some((file) => file.production_area_code === area.code));
  const owners = Object.fromEntries((order.order_production_assignments || []).map((item) => [item.production_area_code, item.assigned_to]));
  const assignments = { ...getPreselectedAssignments(areas, team, owners), ...chosen };
  const isReady = areas.length > 0 && areas.every((area) => assignments[area.code]);

  return (
    <BoardWindow
      title={TITLE}
      description="Elige quién produce cada parte."
      stage={getOrderStage(order.status).stage}
      onTop
      busy={busy}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          <button type="button" className="bw-button bw-button--soft" disabled={busy} onClick={onClose}>Volver</button>
          <button type="button" className="bw-button" disabled={!isReady || busy} onClick={() => onConfirm(assignments)}>{busy ? "Guardando…" : "Guardar cambio"}</button>
        </div>
      )}
    >
      <OrderSummaryRow order={order} />
      {team.status === "loading" && <p className="bw-muted" role="status">Cargando personas…</p>}
      {team.status === "failed" && <BoardNote action={{ label: "Reintentar", onClick: reload }}>No se pudieron cargar las áreas y su gente.</BoardNote>}
      {areas.length > 0 && (
        <div className="bw-rows">
          {areas.map((area) => {
            const people = getAreaProducers(area.code, team);
            const count = files.filter((file) => file.production_area_code === area.code).length;
            return (
              <label className="bw-row" key={area.code}>
                <span>
                  <b>{area.label}</b>
                  <small>{count} archivo{count === 1 ? "" : "s"}</small>
                </span>
                <span className="bw-select">
                  <select className="bw-input" value={assignments[area.code] || ""} onChange={(event) => setChosen((current) => ({ ...current, [area.code]: event.target.value }))} disabled={busy || !people.length}>
                    <option value="">Elegir persona</option>
                    {people.map((person) => <option key={person.id} value={person.id}>{getReceiverLabel(person, area.leaderId)}</option>)}
                  </select>
                  <BoardIcon name="chevron" />
                </span>
                {!people.length && <small className="is-error">No hay nadie activo en esta área.</small>}
              </label>
            );
          })}
        </div>
      )}
    </BoardWindow>
  );
}
