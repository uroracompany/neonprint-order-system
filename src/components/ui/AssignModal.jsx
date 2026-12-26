// Chooses who has an order: in Ventas, Diseño, Caja or Entrega. A Semi-Administrador may also keep it
// (`allowSelfAssignment`), and Administración (`withMe`). The main button says the same as the title unless it gets a
// `confirmLabel`.
import { useEffect, useState } from "react";
import { listActiveSemiAdmins, listProfilesByRole } from "../../services/profilesService";
import { getOrderStage } from "../../utils/orderStage";
import { toUserMessage } from "../../utils/userFacingError";
import OrderSummaryRow from "../orders/OrderSummaryRow";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import PersonPicker from "../workbench/PersonPicker";

const ROLES = {
  seller: { area: "Ventas", question: "¿Quién la va a atender?", nobody: "No hay vendedores activos." },
  designer: { area: "Diseño", question: "¿Quién la va a diseñar?", nobody: "No hay diseñadores activos." },
  quote: { area: "Caja", question: "¿Quién la va a cobrar?", nobody: "No hay nadie activo en Caja." },
  delivery: { area: "Entrega", question: "¿Quién la va a entregar?", nobody: "No hay nadie activo en Entrega." },
};

async function loadCandidates({ role, filterActive, onlyId, allowSelfAssignment, meId }) {
  let query = listProfilesByRole(role);
  if (filterActive) {
    query = query
      .or("employment_status.eq.true,employment_status.is.null")
      .is("deleted_at", null);
  } else if (onlyId) {
    query = query.eq("employment_status", true);
  }
  if (onlyId) query = query.eq("id", onlyId);

  // Owner decision D1: a semi_admin may also hold Caja, so self-assignment lists semi_admins for every role.
  const semiAdminQuery = allowSelfAssignment
    ? listActiveSemiAdmins()
    : Promise.resolve({ data: [], error: null });

  const [profiles, semiAdmins] = await Promise.all([query, semiAdminQuery]);
  const error = profiles.error || semiAdmins.error;
  if (error) throw error;
  const people = profiles.data || [];
  if (meId) return [{ id: meId }, ...people.filter(({ id }) => id !== meId)];
  return [...people, ...(semiAdmins.data || []).filter((person) => !people.some(({ id }) => id === person.id))];
}

export function AssignModal({
  open,
  onClose,
  onConfirm,
  order,
  loading,
  role,
  filterActive = false,
  defaultUserId = "",
  lockedDeliveryId = "",
  allowSelfAssignment = false,
  withMe = false,
  currentUserId = "",
  // Who gives it away, so they are not in the list.
  withoutId = "",
  title,
  description,
  confirmLabel,
}) {
  const [people, setPeople] = useState(null);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const { area, question, nobody } = ROLES[role];
  const hasLockedDelivery = role === "delivery" && Boolean(lockedDeliveryId);
  const previousId = hasLockedDelivery ? lockedDeliveryId : defaultUserId;

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    const getDetail = (person) => {
      if (person.id === currentUserId) return "Me quedo con ella";
      if (person.id === previousId) return "La tuvo antes";
      return person.role === "semi_admin" ? "Semi-Administrador" : undefined;
    };
    // First the one who had it, then oneself.
    const getRank = ({ id }) => (id === previousId ? 0 : id === currentUserId ? 1 : 2);
    setPeople(null);
    setSelectedUserId("");
    setError("");
    loadCandidates({ role, filterActive, onlyId: hasLockedDelivery ? lockedDeliveryId : "", allowSelfAssignment, meId: withMe ? currentUserId : "" }).then((everybody) => {
      if (!active) return;
      const candidates = everybody.filter(({ id }) => id !== withoutId);
      setPeople(candidates
        .map((person) => ({ id: person.id, name: person.id === currentUserId ? "Yo" : person.name || area, detail: getDetail(person) }))
        .sort((one, other) => getRank(one) - getRank(other)));
      // With only one person there is nothing to choose.
      const suggested = candidates.find(({ id }) => id === previousId) || (candidates.length === 1 ? candidates[0] : null);
      setSelectedUserId(suggested?.id || "");
    }).catch((loadError) => {
      if (active) setError(toUserMessage(loadError, "No se pudo cargar la lista de personas.", { context: "AssignModal" }).message);
    });
    return () => { active = false; };
  }, [open, attempt, role, area, filterActive, hasLockedDelivery, lockedDeliveryId, allowSelfAssignment, withMe, currentUserId, previousId, withoutId]);

  if (!open || !order) return null;

  const windowTitle = title || `Enviar a ${area}`;

  return (
    <BoardWindow
      title={windowTitle}
      description={description}
      stage={getOrderStage(order.status).stage}
      onTop
      busy={loading}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          <button type="button" className="bw-button bw-button--soft" disabled={loading} onClick={onClose}>Volver</button>
          <button type="button" className="bw-button" disabled={loading || !selectedUserId} onClick={() => onConfirm(selectedUserId)}>
            {loading ? "Guardando…" : confirmLabel || windowTitle}
          </button>
        </div>
      )}
    >
      <OrderSummaryRow order={order} />
      {hasLockedDelivery && <BoardNote tone="sales" role="note">Esta orden fue devuelta: solo la recibe quien la devolvió.</BoardNote>}
      <PersonPicker
        label={question}
        people={people}
        selectedId={selectedUserId}
        onSelect={setSelectedUserId}
        loadingText="Cargando personas…"
        emptyText={hasLockedDelivery ? "Quien la devolvió ya no está activo, así que no se puede reenviar." : `${nobody} Pide a Administración que agregue a alguien.`}
        error={error}
        onRetry={() => setAttempt((count) => count + 1)}
        disabled={loading}
      />
    </BoardWindow>
  );
}
