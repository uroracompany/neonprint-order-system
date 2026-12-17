import { useId } from "react";
import { Icons } from "../../utils/icons";
import { ClientNameAutocomplete, ClientSelect } from "../ui/ClientCombobox";

export const PHONE_PLACEHOLDER = "Seleccionar Cliente";

export function Field({ label, required, optional, hint, error, errorId, errorRole, htmlFor, labelEnd, children }) {
  return (
    <div className={`ps-field ${error ? "ps-field-error" : ""}`}>
      {labelEnd ? (
        <div className="ps-field-label-row">
          <label className="ps-label" htmlFor={htmlFor}>
            {label}
            {required && <span className="ps-label-req">*</span>}
            {optional && <span className="ps-label-opt">(opcional)</span>}
          </label>
          {labelEnd}
        </div>
      ) : (
        <label className="ps-label" htmlFor={htmlFor}>
          {label}
          {required && <span className="ps-label-req">*</span>}
          {optional && <span className="ps-label-opt">(opcional)</span>}
        </label>
      )}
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
  creationMode = "seller",
  values = {},
  onChange = () => {},
  onSelectClient,
  onClientLookupVisibilityChange,
  clients = [],
  clientsLoading = false,
  onClientSearch,
  onClientQueryChange,
  onAddNewClient,
  clientFieldDisabled = false,
  fieldErrors = {},
  minDeliveryDate = "",
  deliveryDateDisabled = false,
  deliveryDateLoading = false,
  designTypeDisabled = false,
  showClientDetails = true,
  showInvoiceNumber = true,
  showDesignType = true,
  showDesignFilesPreview = false,
  showReferenceImages = true,
  // Plan 20261216-ventas-crea-diseno-completa: Sales does not write the work description; the designer adds it.
  showDescription = true,
  designerVoucher = null,
  designFilesPreview = null,
  referenceImages = null,
  // "designer" gives a non-designer form (Sales) the Designer's look: icon type cards, date row and a two-column layout
  // with the uploads on the right. Only presentation changes; the fields, rules and validation stay the caller's.
  appearance = "default",
}) {
  const idPrefix = useId().replace(/:/g, "");
  const isEdit = mode === "edit";
  const invoiceReadOnly = isEdit || creationMode === "designer" || values.invoice_assignment_mode === "cashier";
  const invoiceRequired = values.invoice_assignment_mode !== "cashier";
  const isDesignerOrderForm = creationMode === "designer";
  const isDesignerCreate = creationMode === "designer" && mode !== "edit";
  const designerLook = isDesignerOrderForm || appearance === "designer";
  const sideUploads = appearance === "designer" && !isDesignerOrderForm;
  // Sales creating with the Designer's look picks the client the same way the Designer does: one "Cliente" search box.
  const clientAutocomplete = isDesignerCreate || (appearance === "designer" && !isEdit);
  const clientSelectionError = fieldErrors.client_id || (!showClientDetails && (fieldErrors.client_name || fieldErrors.client_phone));
  const clientSelectionErrorId = `${idPrefix}-client-error`;
  const descriptionErrorId = `${idPrefix}-description-error`;
  const orderTypeErrorId = `${idPrefix}-order-type-error`;
  const deliveryDateErrorId = `${idPrefix}-delivery-date-error`;
  const deliveryDateId = `${idPrefix}-delivery-date`;
  const indefiniteDateToggle = (
    <label className="ps-indefinido-check">
      <input type="checkbox" checked={Boolean(values.indefinido)} onChange={(event) => onChange("indefinido", event.target.checked)} />
      <span>Por definir</span>
    </label>
  );

  const fields = (
    <div className="ps-form-grid" data-testid="order-form-fields" data-form-mode={mode}>
      <div className="col-full client-field-focus">
        <Field
          label={isDesignerOrderForm || clientAutocomplete ? "Cliente" : "Cliente registrado"}
          required
          hint={isDesignerOrderForm || clientAutocomplete ? undefined : "Busca y selecciona un cliente registrado."}
          error={clientSelectionError}
          errorId={clientSelectionErrorId}
          errorRole={clientSelectionError && !isDesignerOrderForm ? "alert" : undefined}
          htmlFor={clientAutocomplete ? `${idPrefix}-client-name` : undefined}
        >
          {clientAutocomplete ? (
            <ClientNameAutocomplete
              clients={clients}
              loading={clientsLoading}
              value={values.client_name || ""}
              onChange={onClientQueryChange}
              onSelect={onSelectClient}
              onSearch={onClientSearch}
              onAddNewClient={onAddNewClient}
              disabled={clientFieldDisabled}
              placeholder="Buscar cliente..."
              inputId={`${idPrefix}-client-name`}
              inputClassName="ps-form-input"
              ariaLabel="Cliente"
              onMenuVisibilityChange={onClientLookupVisibilityChange}
              ariaInvalid={Boolean(clientSelectionError)}
              ariaDescribedBy={clientSelectionError ? clientSelectionErrorId : undefined}
            />
          ) : (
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
          )}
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
          hint={creationMode === "designer" || values.invoice_assignment_mode === "cashier" ? "Caja asignará el código antes de completar el pago." : undefined}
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
        {!isEdit && creationMode !== "designer" && (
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
      {showDescription && <div className="col-full">
        <Field
          label="Descripción del trabajo"
          required
          error={fieldErrors.description}
          errorId={isDesignerCreate ? descriptionErrorId : undefined}
          htmlFor={`${idPrefix}-description`}
        >
          <textarea
            id={`${idPrefix}-description`}
            className="ps-form-input textarea"
            placeholder="Describe el trabajo solicitado por el cliente..."
            value={values.description || ""}
            aria-invalid={isDesignerCreate && fieldErrors.description ? "true" : undefined}
            aria-describedby={isDesignerCreate && fieldErrors.description ? descriptionErrorId : undefined}
            onChange={(event) => onChange("description", event.target.value)}
          />
        </Field>
      </div>}
      <div className="col-full">
        <Field
          label="Tipo de orden"
          required
          error={fieldErrors.order_type}
          errorId={isDesignerCreate ? orderTypeErrorId : undefined}
        >
          <div
            className={`ps-order-type-group${designerLook ? " pd-order-type-group" : ""}`}
            role={designerLook ? "radiogroup" : undefined}
            aria-label={designerLook ? "Tipo de orden" : undefined}
            aria-invalid={isDesignerOrderForm && fieldErrors.order_type ? "true" : undefined}
            aria-describedby={isDesignerOrderForm && fieldErrors.order_type ? orderTypeErrorId : undefined}
          >
            {ORDER_TYPE_OPTIONS.map((option) => (
              <label key={option.val} className={`ps-order-type-card${designerLook ? " pd-order-type-option" : ""} ${values.order_type === option.val ? "selected" : ""} ${option.urgent ? "urgent" : ""}`}>
                <input
                  className={designerLook ? "pd-order-type-input" : undefined}
                  type="radio"
                  name={`${idPrefix}-order_type`}
                  value={option.val}
                  checked={values.order_type === option.val}
                  aria-invalid={isDesignerOrderForm && fieldErrors.order_type ? "true" : undefined}
                  aria-describedby={isDesignerOrderForm && fieldErrors.order_type ? orderTypeErrorId : undefined}
                  onChange={() => onChange("order_type", option.val)}
                  style={designerLook ? undefined : { display: "none" }}
                />
                <div className="ps-order-type-label">
                  {designerLook && (option.urgent
                    ? <Icons.AlertCircle className="pd-order-type-icon" aria-hidden="true" />
                    : <Icons.Clock className="pd-order-type-icon" aria-hidden="true" />)}
                  <span>{designerLook ? (option.urgent ? "911—Urgente" : "Normal") : option.label}</span>
                </div>
                {!designerLook && <div className="ps-order-type-desc">{option.desc}</div>}
              </label>
            ))}
          </div>
        </Field>
      </div>
      {showDesignType && <div className="col-full">
        <Field label="Tipo de diseño" required error={fieldErrors.design_type}>
          <div className={`ps-order-type-group${designerLook ? " pd-order-type-group" : ""}`} role={designerLook ? "radiogroup" : undefined} aria-label={designerLook ? "Tipo de diseño" : undefined}>
            {DESIGN_TYPE_OPTIONS.map((option) => (
              <label key={option.val} className={`ps-order-type-card${designerLook ? " pd-order-type-option" : ""} ${values.design_type === option.val ? "selected" : ""}`} title={designerLook ? option.desc : undefined}>
                <input className={designerLook ? "pd-order-type-input" : undefined} type="radio" name={`${idPrefix}-design_type`} value={option.val} checked={values.design_type === option.val} disabled={designTypeDisabled} onChange={() => onChange("design_type", option.val)} style={designerLook ? undefined : { display: "none" }} />
                <div className="ps-order-type-label">
                  {designerLook && (option.val === "EXTERNAL_DESING"
                    ? <Icons.Upload className="pd-order-type-icon" aria-hidden="true" />
                    : <Icons.Brush className="pd-order-type-icon" aria-hidden="true" />)}
                  <span>{option.label}</span>
                </div>
                {!designerLook && <div className="ps-order-type-desc">{option.desc}</div>}
              </label>
            ))}
          </div>
        </Field>
      </div>}
      {showDesignFilesPreview && !sideUploads && designFilesPreview}
      <div className="col-full">
        <Field
          label="Fecha de entrega"
          required={isDesignerOrderForm}
          optional={!isDesignerOrderForm}
          error={fieldErrors.delivery_date}
          errorId={isDesignerCreate ? deliveryDateErrorId : undefined}
          htmlFor={deliveryDateId}
          labelEnd={creationMode === "designer" && !isDesignerOrderForm ? indefiniteDateToggle : null}
          hint={deliveryDateLoading ? <span role="status">Verificando fecha de entrega…</span> : undefined}
        >
          <div className={`ps-date-row${designerLook ? " pd-date-row" : ""}`}>
            <div className="ps-input-icon-wrap" style={{ flex: 1 }}>
              <span className="ps-input-icon"><Icons.Calendar /></span>
              <input
                id={deliveryDateId}
                className="ps-form-input with-icon"
                type="date"
                value={values.delivery_date || ""}
                min={minDeliveryDate}
                disabled={Boolean(values.indefinido) || deliveryDateDisabled}
                aria-busy={deliveryDateLoading || undefined}
                aria-invalid={isDesignerOrderForm && fieldErrors.delivery_date ? "true" : undefined}
                aria-describedby={isDesignerOrderForm && fieldErrors.delivery_date ? deliveryDateErrorId : undefined}
                onChange={(event) => onChange("delivery_date", event.target.value)}
                style={{ opacity: values.indefinido || deliveryDateDisabled ? 0.4 : 1 }}
              />
            </div>
            {(isDesignerOrderForm || creationMode !== "designer") && indefiniteDateToggle}
          </div>
        </Field>
      </div>
      {showReferenceImages && !sideUploads && referenceImages}
    </div>
  );

  if (creationMode === "designer" && designerVoucher) {
    return (
      <div className="pd-order-create-layout" data-testid="designer-order-create-layout">
        <div className="pd-order-create-fields">{fields}</div>
        <aside className="pd-order-create-voucher" aria-label="Voucher de la orden">
          {designerVoucher}
        </aside>
      </div>
    );
  }

  if (sideUploads) {
    const hasUploads = (showDesignFilesPreview && designFilesPreview) || (showReferenceImages && referenceImages);
    // Without uploads (Sales minimal create) the form is a single column, as wide as the Designer's fields.
    // It still needs the Designer field wrapper: the order-type cards and date row are styled through it.
    if (!hasUploads) return <div className="pd-order-create-fields">{fields}</div>;
    return (
      <OrderFormLayout split fields={fields}>
        {hasUploads && (
          <div className="ps-form-grid">
            {showDesignFilesPreview && designFilesPreview}
            {showReferenceImages && referenceImages}
          </div>
        )}
      </OrderFormLayout>
    );
  }

  return fields;
}
