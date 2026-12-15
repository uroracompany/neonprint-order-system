import { useCallback, useEffect, useRef, useState } from "react";
import { toUserMessage } from "../../utils/userFacingError";
import { supabase } from "../../../supabaseClient";
import { getMinimumDeliveryDate } from "../../utils/deliveryDate";
import { buildDesignerGeneralChanges } from "../../utils/designerFullOrderEdit";
import { formatPhone, searchClients } from "../../utils/clients";
import { buildStorageSafeFileName, uploadOrderAsset } from "../../utils/uploadOrderAsset";
import { resolveOrderAssetUrl } from "../../utils/fileAccess";
import { Icons } from "../../utils/icons";
import { Field } from "./CreateOrderModal";
import FileUploadZone from "../ui/FileUploadZone";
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
  const [clientLookupVisible, setClientLookupVisible] = useState(false);
  const [error, setError] = useState("");
  const [newVoucher, setNewVoucher] = useState(null);
  const [newVoucherUrl, setNewVoucherUrl] = useState("");
  const [existingVoucherUrl, setExistingVoucherUrl] = useState("");
  const [voucherResolving, setVoucherResolving] = useState(false);
  const [loadedVoucherSource, setLoadedVoucherSource] = useState("");
  const [failedVoucherSource, setFailedVoucherSource] = useState("");
  const [voucherUploadProgress, setVoucherUploadProgress] = useState(null);
  const [voucherError, setVoucherError] = useState("");
  const [removeCurrentVoucher, setRemoveCurrentVoucher] = useState(false);
  const previewInputRef = useRef(null);
  const imageSource = newVoucherUrl || (removeCurrentVoucher ? "" : existingVoucherUrl);
  const voucherImageLoaded = Boolean(imageSource && loadedVoucherSource === imageSource);
  const voucherImageFailed = Boolean(imageSource && failedVoucherSource === imageSource);
  const voucherPresent = Boolean(newVoucher || (order?.preview_image && !removeCurrentVoucher));
  const missingRequirements = [];
  if (form && !form.client_id) missingRequirements.push("cliente");
  if (form && !form.description.trim()) missingRequirements.push("descripción");
  if (form && !form.order_type) missingRequirements.push("tipo de orden");
  if (form && !form.indefinido && !form.delivery_date) missingRequirements.push("fecha de entrega o Por definir");
  if (!voucherPresent) missingRequirements.push("Voucher");
  const canSave = missingRequirements.length === 0;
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
    setNewVoucher(null);
    setNewVoucherUrl("");
    setExistingVoucherUrl("");
    setLoadedVoucherSource("");
    setFailedVoucherSource("");
    setVoucherError("");
    setVoucherUploadProgress(null);
    setRemoveCurrentVoucher(false);
  }, [open, order]);

  useEffect(() => {
    if (!open || !order?.preview_image) {
      setExistingVoucherUrl("");
      setVoucherResolving(false);
      return undefined;
    }

    let active = true;
    setVoucherResolving(true);
    setExistingVoucherUrl("");
    resolveOrderAssetUrl(order.preview_image)
      .then((url) => {
        if (!url) throw new Error("No se pudo cargar el Voucher de la orden.");
        if (active) setExistingVoucherUrl(url);
      })
      .catch((resolveError) => {
        if (active) setVoucherError(resolveError?.message || "No se pudo cargar el Voucher de la orden.");
      })
      .finally(() => {
        if (active) setVoucherResolving(false);
      });

    return () => { active = false; };
  }, [open, order?.preview_image]);

  useEffect(() => {
    if (!newVoucher) {
      setNewVoucherUrl("");
      return undefined;
    }
    const url = URL.createObjectURL(newVoucher);
    setNewVoucherUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [newVoucher]);

  if (!open || !order || !form) return null;

  const minimumDeliveryDate = getMinimumDeliveryDate();
  const deliveryDateMin = form.delivery_date && form.delivery_date < minimumDeliveryDate
    ? form.delivery_date
    : minimumDeliveryDate;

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
    if (!form.description.trim()) { setError("Escribe la descripción del trabajo."); return; }
    if (!form.order_type) { setError("Selecciona el tipo de orden."); return; }
    if (!form.indefinido && !form.delivery_date) { setError("Selecciona una fecha de entrega o marca 'Por definir'."); return; }
    if (!voucherPresent) { setVoucherError("Adjunta un Voucher antes de guardar los cambios."); return; }

    setSaving(true);
    setError("");
    try {
      const changes = buildDesignerGeneralChanges({
        ...form,
        order_type: form.order_type === "orden normal" ? "normal" : form.order_type,
        delivery_date: form.indefinido ? null : form.delivery_date,
      });
      if (newVoucher) {
        const fileName = buildStorageSafeFileName(newVoucher, "preview-");
        const previewImage = await uploadOrderAsset({
          bucket: "order-previews",
          path: `orders/${order.id}/preview/${fileName}`,
          file: newVoucher,
          onProgress: (progress) => setVoucherUploadProgress(progress ?? 0),
        });
        if (!previewImage) throw new Error("No se pudo registrar el nuevo Voucher.");
        changes.preview_image = previewImage;
      }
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
      setError(toUserMessage(saveError, "No se pudieron guardar los cambios.").message);
    } finally {
      setVoucherUploadProgress(null);
      setSaving(false);
    }
  };

  return (
    <OrderEditModalShell
      clientLookupVisible={clientLookupVisible}
      open={open}
      onClose={saving ? () => {} : onClose}
      title={`Editar orden #${String(order.id).slice(0, 8).toUpperCase()}`}
      wide
      closeOnEscape={!saving}
      stickyHeader
      hideStripe
      className="ps-create-order-modal ps-modal-form-visual pd-create-order-modal"
      footer={(
        <div className="pd-create-order-footer">
          <p className="pd-create-order-readiness" role="status" aria-live="polite">
            {missingRequirements.length > 0
              ? `Falta: ${missingRequirements.join(", ")}`
              : saving && voucherUploadProgress !== null
                ? `Subiendo Voucher ${voucherUploadProgress}%…`
                : "Todos los campos están listos para guardar."}
          </p>
          <div className="ps-form-actions">
            <button type="button" className="ps-btn-cancel" onClick={onClose} disabled={saving}>Cancelar</button>
            <button type="submit" className="ps-btn-submit" form="designer-full-order-edit-form" disabled={saving || !canSave}>
              {saving ? (voucherUploadProgress === null ? "Guardando…" : `Subiendo Voucher ${voucherUploadProgress}%…`) : "Guardar cambios"}
            </button>
          </div>
        </div>
      )}
    >
      <form id="designer-full-order-edit-form" className="ps-form pd-order-create-fields" onSubmit={handleSave}>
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
          minDeliveryDate={deliveryDateMin}
          onChange={(key, value) => setField(
            key === "design_type" ? "order_design_type" : key,
            key === "order_type" && value === "orden normal" ? "normal" : value,
          )}
          onSelectClient={selectClient}
          clients={clients}
          clientsLoading={clientsLoading}
          onClientSearch={handleClientSearch}
          onClientLookupVisibilityChange={setClientLookupVisible}
          fieldErrors={{}}
          showClientDetails={false}
          showInvoiceNumber={false}
          showDesignType={false}
          showDesignFilesPreview={false}
          showReferenceImages={false}
          designerVoucher={(
            <Field label="Voucher" required error={voucherError}>
              <FileUploadZone
                mode="image"
                replaceMode
                doubleClickToSelect
                inputRef={previewInputRef}
                className={[
                  "file-upload-zone--designer-voucher",
                  voucherPresent ? "file-upload-zone--hidden-picker" : "",
                ].filter(Boolean).join(" ")}
                buttonLabel="Pega o arrastra tu voucher aquí"
                required={!voucherPresent}
                ariaInvalid={Boolean(voucherError)}
                aria-label="Voucher de la orden. Pega (Ctrl+V) o arrastra una imagen aquí. Doble clic para elegir un archivo. Formatos JPG, PNG, WebP, GIF, HEIC o HEIF; máximo 10 MB."
                onFilesAccepted={([file]) => {
                  if (!file) return;
                  setNewVoucher(file);
                  setRemoveCurrentVoucher(false);
                  setVoucherError("");
                  setError("");
                }}
                onError={(message) => setVoucherError(message)}
              >
                <img src="/images/designer-voucher-upload.png" alt="" draggable="false" className="pd-voucher-upload-illustration" />
                <span className="pd-voucher-upload-copy">Pega (Ctrl+V) o arrastra tu voucher aquí</span>
                <span className="pd-voucher-upload-details">Imágenes JPG, PNG, WebP, GIF, HEIC o HEIF · máx. 10 MB · doble clic para elegir</span>
              </FileUploadZone>
              {voucherPresent && (
                <div className="ps-preview-card">
                  <div className="pd-voucher-preview-stage" aria-busy={voucherResolving || Boolean(imageSource && !voucherImageLoaded)}>
                    {(voucherResolving || (imageSource && !voucherImageLoaded)) && (
                      <div className="pd-voucher-preview-skeleton" aria-hidden="true">
                        <span className="pd-voucher-skeleton-paper" />
                      </div>
                    )}
                    {imageSource && !voucherImageFailed ? (
                      <img
                        src={imageSource}
                        alt="Voucher de la orden"
                        className={`ps-preview-img-main${voucherImageLoaded ? " is-loaded" : ""}`}
                        onLoad={() => {
                          setLoadedVoucherSource(imageSource);
                          setFailedVoucherSource("");
                        }}
                        onError={() => {
                          setLoadedVoucherSource(imageSource);
                          setFailedVoucherSource(imageSource);
                          setVoucherError("No se pudo mostrar el Voucher actual. Puedes reemplazarlo.");
                        }}
                      />
                    ) : voucherImageFailed || voucherError ? (
                      <span className="pd-voucher-preview-error" role="status">{voucherError}</span>
                    ) : null}
                  </div>
                  <div className="ps-preview-card-overlay">
                    <div className="ps-preview-card-actions">
                      <button type="button" className="ps-preview-change-btn" disabled={saving} onClick={() => previewInputRef.current?.click()}>
                        <Icons.Refresh aria-hidden="true" />
                        Cambiar voucher
                      </button>
                      <button
                        type="button"
                        className="ps-preview-del-btn"
                        aria-label="Eliminar Voucher"
                        disabled={saving}
                        onClick={() => {
                          if (newVoucher) {
                            setNewVoucher(null);
                            if (!order.preview_image) {
                              setRemoveCurrentVoucher(true);
                              setVoucherError("El Voucher es obligatorio. Adjunta uno para guardar los cambios.");
                            }
                          } else {
                            setRemoveCurrentVoucher(true);
                            setVoucherError("El Voucher es obligatorio. Adjunta uno para guardar los cambios.");
                          }
                        }}
                      >
                        <Icons.Trash aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </Field>
          )}
        />
      </form>
    </OrderEditModalShell>
  );
}
