// "Agregar cliente" of Sales. Mount it to open it. `onDone` gets the client and { reusedExisting }.
import { useRef } from "react";
import useClientForm from "../../hooks/useClientForm";
import BoardWindow from "../workbench/BoardWindow";
import ClientFields from "./ClientFields";
import "./SellerWindows.css";

export default function ClientWindow({ onClose, onDone, onCreateOrder, userId, isSemiAdmin }) {
  const nameRef = useRef(null);
  const client = useClientForm({ active: true, userId, createWithSemiAdminCommand: isSemiAdmin, warnsAboutPhone: true });
  const { form, samePhone, save, saving } = client;
  const isEmpty = !form.name.trim() && !form.phone.trim();
  const isReady = Boolean(form.name.trim() && form.phone.trim() && !samePhone);

  const submit = async (event) => {
    event.preventDefault();
    if (!isReady || saving) return;
    const saved = await save();
    if (saved) onDone(saved.client, { reusedExisting: saved.reusedExisting });
  };

  return (
    <BoardWindow title="Agregar cliente" onClose={onClose} busy={saving} closeOnBackdrop={isEmpty} initialFocusRef={nameRef}>
      <form className="sw-form" onSubmit={submit}>
        <ClientFields
          client={client}
          nameRef={nameRef}
          nameLabel="Nombre del cliente o negocio"
          useExistingLabel="Crear su orden"
          onUseExisting={onCreateOrder}
        />
        <button type="submit" className="sw-button" disabled={!isReady || saving}>{saving ? "Guardando…" : "Guardar cliente"}</button>
      </form>
    </BoardWindow>
  );
}
