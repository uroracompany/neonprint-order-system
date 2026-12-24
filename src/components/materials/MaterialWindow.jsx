// "Agregar material": its name and the area that uses it. Mount it to open it. `onDone` gets the name it was saved with.
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createMaterial, listMaterialAreas } from "../../services/materialsService";
import { toUserMessage } from "../../utils/userFacingError";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import LeaveQuestion from "../workbench/orderforms/LeaveQuestion";
import "../workbench/orderforms/OrderForms.css";

const MIN_NAME_LENGTH = 2;
const SAVE_ERRORS = {
  23505: "Ya existe un material con ese nombre en esta área.",
  42501: "No tienes permiso para agregar materiales.",
};

export default function MaterialWindow({ onClose, onDone }) {
  const nameRef = useRef(null);
  const nameId = useId();
  const areaId = useId();
  const [areas, setAreas] = useState([]);
  const [areasError, setAreasError] = useState("");
  const [name, setName] = useState("");
  const [area, setArea] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const written = name.trim();
  const isReady = written.length >= MIN_NAME_LENGTH && Boolean(area);

  const loadAreas = useCallback(async () => {
    setAreasError("");
    const { data, error: loadError } = await listMaterialAreas();
    if (loadError) setAreasError(toUserMessage(loadError, "No se pudieron cargar las áreas.", { context: "MaterialWindow" }).message);
    else setAreas(data || []);
  }, []);
  useEffect(() => { void loadAreas(); }, [loadAreas]);

  const requestClose = () => {
    if (written && !isLeaving) setIsLeaving(true);
    else onClose();
  };
  const submit = async (event) => {
    event.preventDefault();
    if (!isReady || saving) return;
    setSaving(true);
    setError("");
    const { error: saveError } = await createMaterial({ name: written, production_area_code: area });
    setSaving(false);
    if (saveError) {
      setError(SAVE_ERRORS[saveError.code]
        || toUserMessage(saveError, "No se pudo guardar el material. Inténtalo otra vez.", { context: "MaterialWindow" }).message);
      return;
    }
    onDone(written);
  };

  return (
    <BoardWindow title="Agregar material" onClose={requestClose} busy={saving} initialFocusRef={nameRef}>
      <form className="bw-form" onSubmit={submit}>
        <div className="bw-field">
          <label className="bw-label" htmlFor={nameId}>Nombre del material</label>
          <input
            ref={nameRef}
            id={nameId}
            className="bw-input"
            placeholder="Ej: Vinil mate"
            value={name}
            disabled={saving}
            onChange={(event) => { setName(event.target.value); setError(""); }}
          />
        </div>
        <div className="bw-field">
          <span className="bw-label" id={areaId}>¿Qué área lo usa?</span>
          {areasError
            ? <BoardNote action={{ label: "Reintentar", onClick: loadAreas }}>{areasError}</BoardNote>
            : (
              <div className="of-reasons" role="group" aria-labelledby={areaId}>
                {areas.map(({ code, label }) => (
                  <button
                    key={code}
                    type="button"
                    className="bw-pill"
                    aria-pressed={area === code}
                    disabled={saving}
                    onClick={() => { setArea(code); setError(""); }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
        </div>
        {error && <BoardNote>{error}</BoardNote>}
        {isLeaving
          ? <LeaveQuestion question="¿Salir sin guardar el material?" stayLabel="Seguir editando" onLeave={onClose} onStay={() => setIsLeaving(false)} />
          : <button type="submit" className="bw-button" disabled={!isReady || saving}>{saving ? "Guardando…" : "Guardar material"}</button>}
      </form>
    </BoardWindow>
  );
}
