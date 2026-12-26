import { useId } from "react";
import { Icons } from "../../utils/icons";
import { ClientSelect } from "../ui/ClientCombobox";

export const PHONE_PLACEHOLDER = "Seleccionar Cliente";

export function Field({ label, required, optional, hint, error, errorId, errorRole, htmlFor, children }) {
  return (
    <div className={`ps-field ${error ? "ps-field-error" : ""}`}>
      <label className="ps-label" htmlFor={htmlFor}>
        {label}
        {required && <span className="ps-label-req">*</span>}
        {optional && <span className="ps-label-opt">(opcional)</span>}
      </label>
      {hint && <p className="ps-field-hint">{hint}</p>}
      <div className={`ps-field-input-wrapper ${error ? "has-error" : ""}`}>
        {children}
      </div>
      {error && <p id={errorId} role={errorRole} className="ps-field-error-message">{error}</p>}
    </div>
  );
}

const ORDER_TYPE_OPTIONS = [
  { val: "orden normal", label: "Orden Normal", desc: "Flujo estándar de producción" },
  { val: "orden 911", label: "Orden 911", desc: "Urgente — prioridad maxima", urgent: true },
];

const DESIGN_TYPE_OPTIONS = [
  { val: "INTERNAL_DESING", label: "Diseño Interno", desc: "El diseño lo realiza NeonPrint" },
  { val: "EXTERNAL_DESING", label: "Diseño Externo", desc: "El cliente entrega su diseño" },
];

// Sales keeps its own edit controls and upload rules in both layouts.
export function OrderFormLayout({ split, fields, children }) {
  if (!split) return <>{fields}{children}</>;
  return (
    <div className="pd-order-create-layout pd-order-create-layout--uploads" data-testid="designer-look-order-layout">
      <div className="pd-order-create-fields">{fields}</div>
      {children && (
        <aside className="pd-order-create-uploads" aria-label="Archivos de la orden">
          {children}
        </aside>
      )}
    </div>
  );
}

export default function OrderFormFields({
  mode = "create",
  values = {},
  onChange = () => {},
  onSelectClient,
  onClientLookupVisibilityChange,
  clients = [],
  clientsLoading = false,
  onClientSearch,
  onAddNewClient,
  clientFieldDisabled = false,
  fieldErrors = {},
  minDeliveryDate = "",
  designTypeDisabled = false,
  showClientDetails = true,
  showInvoiceNumber = true,
  showDesignType = true,
  showDesignFilesPreview = false,
  showReferenceImages = true,
  designFilesPreview = null,
  referenceImages = null,
}) {
  const idPrefix = useId().replace(/:/g, "");
  const isEdit = mode === "edit";
  const invoiceReadOnly = isEdit || values.invoice_assignment_mode === "cashier";
  const invoiceRequired = values.invoice_assignment_mode !== "cashier";
  const clientSelectionError = fieldErrors.client_id || (!showClientDetails && (fieldErrors.client_name || fieldErrors.client_phone));
  const clientSelectionErrorId = `${idPrefix}-client-error`;
  const deliveryDateId = `${idPrefix}-delivery-date`;
  const indefiniteDateToggle = (
    <label className="ps-indefinido-check">
      <input type="checkbox" checked={Boolean(values.indefinido)} onChange={(event) => onChange("indefinido", event.target.checked)} />
      <span>Por definir</span>
    </label>
  );

  return (
    <div className="ps-form-grid" data-testid="order-form-fields" data-form-mode={mode}>
      <div className="col-full client-field-focus">
        <Field
          label="Cliente registrado"
          required
          hint="Busca y selecciona un cliente registrado."
          error={clientSelectionError}
          errorId={clientSelectionErrorId}
          errorRole={clientSelectionError ? "alert" : undefined}
        >
          <ClientSelect
            clients={clients}
            loading={clientsLoading}
            value={values.client_id}
            onSelect={onSelectClient}
            onSearch={onClientSearch}
            onAddNewClient={isEdit ? undefined : onAddNewClient}
            disabled={clientFieldDisabled}
            onMenuVisibilityChange={onClientLookupVisibilityChange}
            placeholder="Seleccionar cliente registrado"
            ariaLabel="Cliente registrado"
            ariaInvalid={Boolean(clientSelectionError)}
            ariaDescribedBy={clientSelectionError ? clientSelectionErrorId : undefined}
          />
        </Field>
      </div>
      {showClientDetails && (
        <>
          <div className="col-full">
            <Field label="Nombre del cliente" required error={fieldErrors.client_name} htmlFor={`${idPrefix}-client-name`}>
              <input id={`${idPrefix}-client-name`} className="ps-form-input" placeholder="Seleccionar cliente" value={values.client_name || ""} readOnly disabled />
            </Field>
          </div>
          <div className="col-full">
            <Field label="Teléfono / Contacto" required hint="Se completa desde el cliente registrado" error={fieldErrors.client_phone} htmlFor={`${idPrefix}-client-phone`}>
              <div className="ps-input-icon-wrap">
                <span className="ps-input-icon"><Icons.Phone /></span>
                <input id={`${idPrefix}-client-phone`} className="ps-form-input with-icon" placeholder={PHONE_PLACEHOLDER} value={values.client_phone || values.client_contact || ""} readOnly disabled maxLength="12" />
              </div>
            </Field>
          </div>
        </>
      )}
      {showInvoiceNumber && <div className="col-full">
        <Field
          label="Número de Facturación"
          required={invoiceRequired}
          hint={values.invoice_assignment_mode === "cashier" ? "Caja asignará el código antes de completar el pago." : undefined}
          error={fieldErrors.invoice_number}
          htmlFor={`${idPrefix}-invoice-number`}
        >
          <input
            id={`${idPrefix}-invoice-number`}
            className="ps-form-input"
            placeholder="Ej: FAC-001-2024"
            value={values.invoice_number || ""}
            onChange={(event) => onChange("invoice_number", event.target.value)}
            disabled={invoiceReadOnly}
          />
        </Field>
        {!isEdit && (
          <label className="ps-invoice-assignment-toggle">
            <input
              type="checkbox"
              checked={values.invoice_assignment_mode === "cashier"}
              onChange={(event) => {
                const nextMode = event.target.checked ? "cashier" : "seller";
                onChange("invoice_assignment_mode", nextMode);
                if (nextMode === "cashier") onChange("invoice_number", "");
              }}
            />
            <span>Asignar código de facturación en Caja</span>
          </label>
        )}
      </div>}
      <div className="col-full">
        <Field
          label="Descripción del trabajo"
          required
          error={fieldErrors.description}
          htmlFor={`${idPrefix}-description`}
        >
          <textarea
            id={`${idPrefix}-description`}
            className="ps-form-input textarea"
            placeholder="Describe el trabajo solicitado por el cliente..."
            value={values.description || ""}
            onChange={(event) => onChange("description", event.target.value)}
          />
        </Field>
      </div>
      <div className="col-full">
        <Field
          label="Tipo de orden"
          required
          error={fieldErrors.order_type}
        >
          <div
            className="ps-order-type-group"
          >
            {ORDER_TYPE_OPTIONS.map((option) => (
              <label key={option.val} className={`ps-order-type-card ${values.order_type === option.val ? "selected" : ""} ${option.urgent ? "urgent" : ""}`}>
                <input
                  type="radio"
                  name={`${idPrefix}-order_type`}
                  value={option.val}
                  checked={values.order_type === option.val}
                  onChange={() => onChange("order_type", option.val)}
                  style={{ display: "none" }}
                />
                <div className="ps-order-type-label">
                  <span>{option.label}</span>
                </div>
                <div className="ps-order-type-desc">{option.desc}</div>
              </label>
            ))}
          </div>
        </Field>
      </div>
      {showDesignType && <div className="col-full">
        <Field label="Tipo de diseño" required error={fieldErrors.design_type}>
          <div className="ps-order-type-group">
            {DESIGN_TYPE_OPTIONS.map((option) => (
              <label key={option.val} className={`ps-order-type-card ${values.design_type === option.val ? "selected" : ""}`}>
                <input type="radio" name={`${idPrefix}-design_type`} value={option.val} checked={values.design_type === option.val} disabled={designTypeDisabled} onChange={() => onChange("design_type", option.val)} style={{ display: "none" }} />
                <div className="ps-order-type-label">
                  <span>{option.label}</span>
                </div>
                <div className="ps-order-type-desc">{option.desc}</div>
              </label>
            ))}
          </div>
        </Field>
      </div>}
      {showDesignFilesPreview && designFilesPreview}
      <div className="col-full">
        <Field
          label="Fecha de entrega"
          optional
          error={fieldErrors.delivery_date}
          htmlFor={deliveryDateId}
        >
          <div className="ps-date-row">
            <div className="ps-input-icon-wrap" style={{ flex: 1 }}>
              <span className="ps-input-icon"><Icons.Calendar /></span>
              <input
                id={deliveryDateId}
                className="ps-form-input with-icon"
                type="date"
                value={values.delivery_date || ""}
                min={minDeliveryDate}
                disabled={Boolean(values.indefinido)}
                onChange={(event) => onChange("delivery_date", event.target.value)}
                style={{ opacity: values.indefinido ? 0.4 : 1 }}
              />
            </div>
            {indefiniteDateToggle}
          </div>
        </Field>
      </div>
      {showReferenceImages && referenceImages}
    </div>
  );
}
