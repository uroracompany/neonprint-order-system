// Where a new order of Administración starts and who has it: oneself or somebody of that section. With another person it is not
// ready until one is chosen, so `personId` is null meanwhile.
// - value: { stage, personId }, for createSellerOrder. userId: who creates it.
import { useRolePeople } from "../../hooks/useRolePeople";
import ChoiceField from "../workbench/ChoiceField";
import PersonPicker from "../workbench/PersonPicker";

const STAGES = [{ value: "sales", label: "Ventas" }, { value: "design", label: "Diseño" }];
const WHO = [{ value: "me", label: "Yo" }, { value: "other", label: "Otra persona" }];
const SECTIONS = {
  sales: { role: "seller", label: "Vendedor", empty: "No hay nadie activo en Ventas. Agrégalo en Equipo." },
  design: { role: "designer", label: "Diseñador", empty: "No hay nadie activo en Diseño. Agrégalo en Equipo." },
};

export default function StartPicker({ value, userId, onChange, disabled }) {
  const { stage, personId } = value;
  const isMine = personId === userId;
  const { role, label, empty } = SECTIONS[stage];
  const people = useRolePeople(isMine ? null : role);

  return (
    <>
      <ChoiceField label="¿Dónde empieza?" value={stage} options={STAGES} disabled={disabled} onChange={(next) => onChange({ stage: next, personId: isMine ? userId : null })} />
      <ChoiceField label="¿Quién la lleva?" value={isMine ? "me" : "other"} options={WHO} disabled={disabled} onChange={(who) => onChange({ stage, personId: who === "me" ? userId : null })} />
      {!isMine && (
        <PersonPicker
          label={label}
          people={people.list}
          selectedId={personId}
          onSelect={(id) => onChange({ stage, personId: id })}
          loadingText="Cargando personas…"
          emptyText={empty}
          error={people.failed ? "No se pudo cargar la lista de personas." : ""}
          onRetry={people.retry}
          disabled={disabled}
        />
      )}
    </>
  );
}
