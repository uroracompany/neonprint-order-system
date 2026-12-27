// A new material or finish (`item` null), or the changes of one and the way to remove it. `kind`: "material" or "termination".
// onSaved(message).
import { useState } from "react";
import { PRODUCTION_AREAS } from "../../utils/constants";
import { toUserMessage } from "../../utils/userFacingError";
import { CATALOGS } from "../../utils/workshopCatalogs";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import ChoiceField from "../workbench/ChoiceField";
import ConfirmWindow from "../workbench/ConfirmWindow";
import TextField from "../workbench/TextField";

const MIN_NAME_LENGTH = 2;
const AREAS = PRODUCTION_AREAS.map(({ code, label }) => ({ value: code, label }));

export default function CatalogItemWindow({ kind, item, onSaved, onClose }) {
  const catalog = CATALOGS[kind];
  const [name, setName] = useState(item?.name || "");
  const [area, setArea] = useState(item?.production_area_code || "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [isRemoving, setIsRemoving] = useState(false);
  const written = name.trim();
  const isSame = item && written === item.name && area === item.production_area_code;

  const send = async (request, done, failure) => {
    setBusy(true);
    setProblem("");
    const { error } = await request;
    setBusy(false);
    setIsRemoving(false);
    if (!error) onSaved(done);
    else setProblem(error.code === "23505" ? catalog.exists : toUserMessage(error, failure, { context: "CatalogItemWindow" }).message);
  };
  const save = (event) => {
    event.preventDefault();
    const values = { name: written, production_area_code: area };
    void send(item ? catalog.update(item.id, values) : catalog.create(values), item ? `${written}: cambios guardados` : `${written} ya se puede elegir`, "No se pudo guardar. Inténtalo otra vez.");
  };

  return (
    <BoardWindow
      title={item ? catalog.edit : catalog.add}
      stage="production"
      busy={busy}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          {item && <button type="button" className="bw-link" disabled={busy} onClick={() => setIsRemoving(true)}>Eliminar</button>}
          <button type="button" className="bw-button bw-button--soft" disabled={busy} onClick={onClose}>Volver</button>
          <button type="submit" form="ad-catalog" className="bw-button" disabled={busy || written.length < MIN_NAME_LENGTH || !area || isSame}>{busy ? "Guardando…" : item ? "Guardar" : "Agregar"}</button>
        </div>
      )}
    >
      <form id="ad-catalog" className="bw-form" onSubmit={save}>
        <TextField label="Nombre" placeholder={catalog.example} value={name} disabled={busy} onChange={(value) => { setName(value); setProblem(""); }} />
        <ChoiceField label="¿Dónde se usa?" options={AREAS} value={area} disabled={busy} onChange={setArea} />
        {problem && <BoardNote>{problem}</BoardNote>}
      </form>
      {isRemoving && (
        <ConfirmWindow
          title={`¿Eliminar ${item.name}?`}
          hint="Ya no se podrá elegir. En los archivos que ya se hicieron queda escrito."
          confirmLabel="Eliminar"
          busyLabel="Eliminando…"
          danger
          busy={busy}
          onClose={() => setIsRemoving(false)}
          onConfirm={() => send(catalog.remove(item.id), `${item.name} se eliminó`, "No se pudo eliminar. Inténtalo otra vez.")}
        />
      )}
    </BoardWindow>
  );
}
