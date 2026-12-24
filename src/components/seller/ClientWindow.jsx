// "Agregar cliente" of Sales. Mount it to open it. `onDone` gets the client and { reusedExisting }.
import { useRef, useState } from "react";
import useClientForm from "../../hooks/useClientForm";
import BoardWindow from "../workbench/BoardWindow";
import ClientFields from "./ClientFields";
import LeaveQuestion from "./LeaveQuestion";
import "./SellerWindows.css";

export default function ClientWindow({ onClose, onDone, onCreateOrder, userId, isSemiAdmin }) {
  const nameRef = useRef(null);
  const client = useClientForm({ active: true, userId, createWithSemiAdminCommand: isSemiAdmin, warnsAboutPhone: true });
  const { form, samePhone, save, saving } = client;
  const isEmpty = !form.name.trim() && !form.phone.trim();
  const [isLeaving, setIsLeaving] = useState(false);
  const requestClose = () => {
    if (!isEmpty && !isLeaving) setIsLeaving(true);
    else onClose();
  };
  const isReady = Boolean(form.name.trim() && form.phone.trim() && !samePhone);

  const submit = async (event) => {
    event.preventDefault();
    if (!isReady || saving) return;
    const saved = await save();
    if (saved) onDone(saved.client, { reusedExisting: saved.reusedExisting });
  };

  return (
    <BoardWindow title="Agregar cliente" onClose={requestClose} busy={saving} initialFocusRef={nameRef}>
      <form className="bw-form" onSubmit={submit}>
        <ClientFields
          client={client}
          nameRef={nameRef}
          nameLabel="Nombre del cliente o negocio"
          useExistingLabel="Crear su orden"
          onUseExisting={onCreateOrder}
        />
        {isLeaving
          ? <LeaveQuestion question="¿Salir sin guardar el cliente?" stayLabel="Seguir editando" onLeave={onClose} onStay={() => setIsLeaving(false)} />
          : <button type="submit" className="bw-button" disabled={!isReady || saving}>{saving ? "Guardando…" : "Guardar cliente"}</button>}
      </form>
    </BoardWindow>
  );
}
