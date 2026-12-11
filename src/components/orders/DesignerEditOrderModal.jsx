import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../../supabaseClient";
import { getMinimumDeliveryDate } from "../../utils/deliveryDate";
import { buildDesignerGeneralChanges } from "../../utils/designerFullOrderEdit";
import { formatPhone, searchClients } from "../../utils/clients";
import OrderFormFields from "./OrderFormFields";
import OrderEditModalShell from "./OrderEditModalShell";

export default function DesignerEditOrderModal({
  open,
  order,
  clients = [],
  clientsLoading = false,
  onClose,
  onSaved,
}) {
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const handleClientSearch = useCallback((query) => searchClients(supabase, query), []);

  useEffect(() => {
    if (!open || !order) return;
    setForm({
      client_id: order.client_id || null,
      client_name: order.client_name || "",
      client_contact: order.client_contact || "",
      order_type: order.order_type || "normal",
      description: order.description || "",
      delivery_date: order.delivery_date ? String(order.delivery_date).slice(0, 10) : "",
      indefinido: !order.delivery_date,
      order_design_type: order.order_design_type || "INTERNAL_DESING",
    });
    setError("");
  }, [open, order]);

  if (!open || !order || !form) return null;

  const setField = (key, value) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setError("");
  };

  const selectClient = (client) => {
    setForm((previous) => ({
      ...previous,
      client_id: client?.id || null,
      client_name: client?.name || "",
      client_contact: client?.phone ? formatPhone(client.phone) : "",
    }));
    setError("");
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (saving) return;
    if (!form.client_id) { setError("Selecciona un cliente registrado."); return; }
    if (!form.indefinido && !form.delivery_date) { setError("Selecciona una fecha de entrega o marca 'Por definir'."); return; }

    setSaving(true);
    setError("");
    try {
      const changes = buildDesignerGeneralChanges({
        ...form,
        order_type: form.order_type === "orden normal" ? "normal" : form.order_type,
        delivery_date: form.indefinido ? null : form.delivery_date,
      });
      const { error: saveError } = await supabase.rpc("designer_update_full_order", {
        p_order_id: order.id,
        p_expected_updated_at: order.updated_at,
        p_changes: changes,
        p_active_file_specs: [],
        p_new_production_files: [],
      });
      if (saveError) throw saveError;
      await onSaved?.(order.id);
      onClose?.();
    } catch (saveError) {
      setError(saveError?.message || "No se pudieron guardar los cambios.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <OrderEditModalShell
      open={open}
      onClose={saving ? () => {} : onClose}
      title={`Editar orden #${String(order.id).slice(0, 8).toUpperCase()}`}
      closeOnEscape={!saving}
      stickyHeader
      hideStripe
      className="ps-create-order-modal ps-modal-form-visual"
      footer={(
        <div className="ps-form-actions">
          <button type="button" className="ps-btn-cancel" onClick={onClose} disabled={saving}>Cancelar</button>
          <button type="submit" className="ps-btn-submit" form="designer-full-order-edit-form" disabled={saving || !form.client_id}>
            {saving ? "Guardando…" : "Guardar cambios"}
          </button>
        </div>
      )}
    >
      <form id="designer-full-order-edit-form" className="ps-form" onSubmit={handleSave}>
        {error && <div className="ps-form-error" role="alert">{error}</div>}
        <OrderFormFields
          mode="edit"
          creationMode="designer"
          values={{
            ...form,
            client_phone: form.client_contact,
            invoice_number: order.invoice_number || "",
            invoice_assignment_mode: "cashier",
            order_type: form.order_type === "normal" ? "orden normal" : form.order_type,
            design_type: form.order_design_type,
          }}
          minDeliveryDate={getMinimumDeliveryDate()}
          onChange={(key, value) => setField(
            key === "design_type" ? "order_design_type" : key,
            key === "order_type" && value === "orden normal" ? "normal" : value,
          )}
          onSelectClient={selectClient}
          clients={clients}
          clientsLoading={clientsLoading}
          onClientSearch={handleClientSearch}
          fieldErrors={{}}
          showClientDetails={false}
          showInvoiceNumber={false}
          showDesignType={false}
          showDesignFilesPreview={false}
          showReferenceImages={false}
        />
      </form>
    </OrderEditModalShell>
  );
}
