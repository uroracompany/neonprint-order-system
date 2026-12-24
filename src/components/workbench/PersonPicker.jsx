// List of people where one is chosen, with what it shows while it loads, when nobody is available and when it failed.
import { useId } from "react";
import PersonOption from "./PersonOption";

export default function PersonPicker({
  label,
  // null while they load. Each one: { id, name, detail? }.
  people,
  selectedId,
  onSelect,
  loadingText,
  emptyText,
  error = "",
  onRetry,
  disabled = false,
}) {
  const labelId = useId();
  return (
    <div className="bw-picker">
      <span className="bw-label" id={labelId}>{label}</span>
      {error && <div className="bw-note" data-tone="returned" role="alert"><span>{error}</span><button type="button" onClick={onRetry}>Reintentar</button></div>}
      {!error && !people && <p className="bw-muted" role="status">{loadingText}</p>}
      {!error && people?.length === 0 && <p className="bw-muted" role="status">{emptyText}</p>}
      {people?.length > 0 && (
        <div className="po-list bw-picker__list" role="group" aria-labelledby={labelId}>
          {people.map((person) => (
            <PersonOption
              key={person.id}
              name={person.name}
              detail={person.detail}
              selected={person.id === selectedId}
              disabled={disabled}
              onClick={() => onSelect(person.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
