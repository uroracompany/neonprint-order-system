import useClientForm from "../../hooks/useClientForm";
import { Icons } from "../../utils/icons";
import { Modal, Field } from "../orders/CreateOrderModal";
import { formatPhone } from "../../utils/clients";
import "./CreateClientModal.css";

export default function CreateClientModal({ open, onClose, onCreated, supabase, userId, initialValues = null, createWithSemiAdminCommand = false }) {
  const { form, change, save, saving, error, fieldErrors, sameName } = useClientForm({
    active: open,
    supabase,
    userId,
    initialValues,
    createWithSemiAdminCommand,
  });

  if (!open) return null;

  const handleSubmit = async () => {
    const saved = await save();
    if (!saved) return;
    await onCreated?.(saved.client, { reusedExisting: saved.reusedExisting });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Agregar cliente"
      stickyHeader
      hideStripe
      className="ps-file-details-modal ps-modal-form-visual"
      footer={
        <div className="ps-form-actions">
          <button type="button" className="ps-btn-cancel" onClick={onClose} disabled={saving}>Cancelar</button>
          <button type="button" className="ps-btn-submit" onClick={handleSubmit} disabled={saving}>
            {saving ? <><span className="ps-btn-spinner" /> Guardando...</> : <><Icons.Plus aria-hidden="true" /> Agregar cliente</>}
          </button>
        </div>
      }
    >
      <div className="ps-file-details-content">
        {error && <p className="ps-form-error-banner" role="alert">{error}</p>}

        <Field label="Nombre del cliente" required error={fieldErrors.name}>
          <input
            className="ps-form-input"
            value={form.name}
            onChange={e => change("name", e.target.value)}
            placeholder="Nombre del cliente"
            autoComplete="name"
            autoFocus
          />
          {!fieldErrors.name && sameName && (
            <p className="crm-field-warning">
              Ya existe un cliente con este nombre: {sameName.name} - {formatPhone(sameName.phone) || "sin telefono"}. Puedes continuar si es otra persona.
            </p>
          )}
        </Field>

        <Field label="Número de teléfono" required error={fieldErrors.phone}>
          <input
            type="tel"
            className="ps-form-input"
            value={form.phone}
            onChange={e => change("phone", e.target.value)}
            placeholder="+1 555 123 4567"
            autoComplete="tel"
          />
        </Field>
      </div>
    </Modal>
  );
}
