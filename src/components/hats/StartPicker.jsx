// Who has a new order of Administración, which starts in Diseño: oneself or a designer. With another person it is not ready until one
// is chosen, so `personId` is null meanwhile. `onChange(personId)`. userId: who creates it.
import { useRolePeople } from "../../hooks/useRolePeople";
import ChoiceField from "../workbench/ChoiceField";
import PersonPicker from "../workbench/PersonPicker";

const WHO = [{ value: "me", label: "Yo" }, { value: "other", label: "Otra persona" }];

export default function StartPicker({ personId, userId, onChange, disabled }) {
  const isMine = personId === userId;
  const people = useRolePeople(isMine ? null : "designer");

  return (
    <>
      <ChoiceField label="¿Quién la lleva?" value={isMine ? "me" : "other"} options={WHO} disabled={disabled} onChange={(who) => onChange(who === "me" ? userId : null)} />
      {!isMine && (
        <PersonPicker
          label="Diseñador"
          people={people.list}
          selectedId={personId}
          onSelect={onChange}
          loadingText="Cargando personas…"
          emptyText="No hay nadie activo en Diseño. Agrégalo en Equipo."
          error={people.failed ? "No se pudo cargar la lista de personas." : ""}
          onRetry={people.retry}
          disabled={disabled}
        />
      )}
    </>
  );
}
