import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { supabase } from "../../../supabaseClient";
import { Icons } from "../../utils/icons";
import TrackingNameCombobox from "../ui/TrackingNameCombobox";
import FileUploadZone from "../ui/FileUploadZone";
import FileCard from "../FileCard";
import { ORDER_STATUS, PRODUCTION_AREAS } from "../../utils/constants";
import { serializeReferenceImages } from "../../utils/orderAssets";
import { buildProductionFileRows, isProductionFileDetailsComplete } from "../../utils/production";
import { mapWithConcurrency } from "../../utils/async";
import { buildStorageSafeFileName, formatFileSize, uploadOrderAsset } from "../../utils/uploadOrderAsset";
import { canDecodeAsImage, compressImage, REF_IMAGE_CONFIG, validateReferenceImages } from "../../utils/imageValidation";
import { formatPhone, getSelectedClientOrderFields } from "../../utils/clients";
import { isServerSideError, isTechnicalMessage, toUserMessage } from "../../utils/userFacingError";
import { getMinimumDeliveryDate, isDeliveryDateInPast, isDeliveryDateBeforeBusinessDate, isValidDateKey } from "../../utils/deliveryDate";
import OrderFormFields, { Field, PHONE_PLACEHOLDER } from "./OrderFormFields";
import "../../css-components/designer-order-creation.css";

export { Field, PHONE_PLACEHOLDER };

const EMPTY_FORM = {
  design_file_areas: [],
  design_file_labels: [],
  design_file_materials: [],
  design_file_terminations: [],
  client_id: null,
  client_name: "",
  client_phone: "",
  invoice_number: "",
  invoice_assignment_mode: "seller",
  description: "",
  materials: [],
  termination_type: "",
  order_type: "",
  design_type: "",
  delivery_date: "",
  indefinido: false,
  design_files: [],
  design_preview: null,
  reference_images: [],
};

const getInitialForm = (creationMode = "seller", internalDesignOnly = false, cashierInvoiceOnly = false) => ({
  ...EMPTY_FORM,
  invoice_assignment_mode: creationMode === "designer" || cashierInvoiceOnly ? "cashier" : "seller",
  design_type: creationMode === "designer" || internalDesignOnly ? "INTERNAL_DESING" : "",
  order_type: creationMode === "designer" ? "orden normal" : "",
});

const ORDER_DRAFT_STORAGE_PREFIX = "neonprint:create-order-draft:v1";
const modalStack = [];
let modalScrollLockDepth = 0;
let modalScrollRestore = null;

const isTopModal = (modalId) => modalStack[modalStack.length - 1] === modalId;

const acquireModalLayer = (modalId) => {
  modalStack.push(modalId);
  if (modalScrollLockDepth === 0) {
    modalScrollRestore = {
      body: document.body.style.overflow,
      html: document.documentElement.style.overflow,
    };
  }
  modalScrollLockDepth += 1;
  document.body.style.overflow = "hidden";
  document.documentElement.style.overflow = "hidden";
};

const releaseModalLayer = (modalId) => {
  const index = modalStack.lastIndexOf(modalId);
  if (index === -1) return;
  modalStack.splice(index, 1);
  modalScrollLockDepth = Math.max(0, modalScrollLockDepth - 1);

  if (modalScrollLockDepth === 0 && modalScrollRestore) {
    document.body.style.overflow = modalScrollRestore.body;
    document.documentElement.style.overflow = modalScrollRestore.html;
    modalScrollRestore = null;
  }
};

const getOrderDraftStorageKey = (userId) => (
  userId ? `${ORDER_DRAFT_STORAGE_PREFIX}:${userId}` : null
);

const clearOrderDraft = (userId) => {
  const key = getOrderDraftStorageKey(userId);
  if (!key) return;

  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Nothing else is required when session storage is unavailable.
  }
};

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
  stickyHeader = false,
  className = "",
  bodyClassName = "",
  bodyOverlay = null,
  footerClassName = "",
  closeOnBackdrop = false,
  closeOnEscape = false,
  hideStripe = false,
  overlayClassName = "",
  headerContent = null,
  headerActions = null,
  footer = null,
  returnFocusFallback = null,
}) {
  const titleId = useId();
  const overlayRef = useRef(null);
  const modalRef = useRef(null);
  const closeButtonRef = useRef(null);
  const modalIdRef = useRef(Symbol("neonprint-modal"));
  const onCloseRef = useRef(onClose);
  const closeOnBackdropRef = useRef(closeOnBackdrop);
  const closeOnEscapeRef = useRef(closeOnEscape);

  useEffect(() => {
    onCloseRef.current = onClose;
    closeOnBackdropRef.current = closeOnBackdrop;
    closeOnEscapeRef.current = closeOnEscape;
  }, [closeOnBackdrop, closeOnEscape, onClose]);

  useEffect(() => {
    if (!open) return undefined;

    const modalId = modalIdRef.current;
    const previousActiveElement = document.activeElement;
    const fallbackFocusElement = typeof returnFocusFallback === "string"
      ? previousActiveElement?.closest?.(".pq-root")?.querySelector(returnFocusFallback) || null
      : returnFocusFallback;
    acquireModalLayer(modalId);

    const focusCloseButton = window.requestAnimationFrame(() => {
      closeButtonRef.current?.focus({ preventScroll: true });
    });

    const handleKeyDown = (event) => {
      if (!isTopModal(modalId)) return;

      if (event.key === "Escape" && closeOnEscapeRef.current) {
        event.preventDefault();
        onCloseRef.current?.();
        return;
      }

      if (event.key !== "Tab" || !modalRef.current) return;

      const focusableElements = modalRef.current.querySelectorAll(
        'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      const focusable = Array.from(focusableElements).filter(
        (element) => element.tabIndex >= 0 && !element.disabled && !element.closest('[hidden], [aria-hidden="true"], [inert]')
      );

      if (focusable.length === 0) {
        event.preventDefault();
        modalRef.current.focus({ preventScroll: true });
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      window.cancelAnimationFrame(focusCloseButton);
      document.removeEventListener("keydown", handleKeyDown);
      releaseModalLayer(modalId);
      const focusTarget = previousActiveElement?.isConnected ? previousActiveElement : fallbackFocusElement;
      if (focusTarget?.isConnected && typeof focusTarget.focus === "function") {
        focusTarget.focus({ preventScroll: true });
      }
    };
  }, [open, returnFocusFallback]);

  if (!open) return null;

  const handleBackdropClick = (event) => {
    if (closeOnBackdropRef.current && event.target === event.currentTarget) {
      onCloseRef.current?.();
    }
  };

  const handleCloseClick = () => {
    onCloseRef.current?.();
  };

  const modalElement = (
    <div ref={overlayRef} className={`ps-modal-overlay ${overlayClassName}`.trim()} onClick={handleBackdropClick}>
      <div
        ref={modalRef}
        className={`ps-modal ${wide ? "wide" : "narrow"} ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        {!hideStripe && <div className="ps-modal-stripe" aria-hidden="true" />}
        <div className={`ps-modal-header ${stickyHeader ? "is-sticky" : ""}`}>
          {headerContent ? (
            <div className="ps-modal-header-custom" id={titleId}>{headerContent}</div>
          ) : (
            <span id={titleId} className="ps-modal-title">{title}</span>
          )}
          {headerActions && <div className="ps-modal-header-actions">{headerActions}</div>}
          <button ref={closeButtonRef} type="button" className="ps-modal-close" onClick={handleCloseClick} aria-label="Cerrar modal"><Icons.Close /></button>
        </div>
        <div className={`ps-modal-body ${bodyClassName}`.trim()}>
          {bodyOverlay}
          {children}
        </div>
        {footer && <div className={`ps-modal-footer ${footerClassName}`.trim()}>{footer}</div>}
      </div>
    </div>
  );

  return createPortal(modalElement, document.body);
}

export function ProductionAreaSelect({ value, onChange, className = "ps-form-input", isError, disabled = false, ariaLabelledBy }) {
  return (
    <select aria-labelledby={ariaLabelledBy} className={`${className}${isError ? " ps-input-error" : ""}`} value={value || ""} onChange={(event) => onChange(event.target.value)} disabled={disabled}>
      <option value="">Tipo de produccion</option>
      {PRODUCTION_AREAS.map((area) => (
        <option key={area.code} value={area.code}>{area.label}</option>
      ))}
    </select>
  );
}

function useCatalogDropdown(disabled) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", handler);
    return () => document.removeEventListener("pointerdown", handler);
  }, []);

  const toggle = () => {
    if (!disabled) setOpen((current) => !current);
  };

  return { open, setOpen, ref, toggle };
}

function CatalogOption({ children, selected = false, onClick, className = "" }) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      className={`ps-multimat-option ${selected ? "selected" : ""} ${className}`.trim()}
      onClick={onClick}
    >
      <span className="ps-multimat-check">{selected ? "✓" : ""}</span>
      {children}
    </button>
  );
}

const areCatalogValuesEqual = (left = [], right = []) => (
  left.length === right.length && left.every((value, index) => value === right[index])
);

export function CatalogSelector({
  value,
  onChange,
  options = [],
  multiple = false,
  disabled = false,
  ariaLabel,
  ariaLabelledBy,
  placeholder,
  listboxLabel,
  emptyMessage = "No hay elementos registrados",
  customActionLabel,
  customInputPlaceholder,
  customInputAriaLabel,
}) {
  const [customMode, setCustomMode] = useState(false);
  const [customValue, setCustomValue] = useState("");
  const normalizeValue = useCallback((nextValue) => {
    if (multiple) return Array.isArray(nextValue) ? nextValue : [];
    return nextValue ? [nextValue] : [];
  }, [multiple]);
  const initialValue = normalizeValue(value);
  const [selectedValues, setSelectedValues] = useState(initialValue);
  const customInputRef = useRef(null);
  const selectedRef = useRef(initialValue);
  const pendingCommitRef = useRef(null);
  const { open, setOpen, ref } = useCatalogDropdown(disabled);

  useEffect(() => {
    const nextValue = normalizeValue(value);
    if (pendingCommitRef.current) {
      if (areCatalogValuesEqual(nextValue, pendingCommitRef.current)) {
        pendingCommitRef.current = null;
      } else {
        return;
      }
    }
    selectedRef.current = nextValue;
    setSelectedValues(nextValue);
  }, [normalizeValue, value]);

  const toggleDropdown = () => {
    if (disabled) return;
    if (open) {
      setOpen(false);
      setCustomMode(false);
      setCustomValue("");
      return;
    }
    setCustomMode(false);
    setCustomValue("");
    setOpen(true);
  };

  const displayedSelected = selectedValues;

  const applySelection = (nextSelected) => {
    const normalized = nextSelected
      .map((item) => String(item || "").trim())
      .filter(Boolean);
    pendingCommitRef.current = normalized;
    selectedRef.current = normalized;
    setSelectedValues(normalized);
    onChange(multiple ? normalized : normalized[0] || "");
  };

  const selectOption = (option) => {
    if (disabled) return;
    const current = selectedRef.current;
    if (current.includes(option)) return;
    applySelection(multiple ? [...current, option] : [option]);
  };
  const remove = (option) => {
    if (disabled) return;
    setCustomMode(false);
    setCustomValue("");
    applySelection(selectedRef.current.filter((valueItem) => valueItem !== option));
  };

  const openCustomMode = () => {
    if (disabled) return;
    const currentValue = selectedRef.current[0] || "";
    const customDraft = currentValue && !options.includes(currentValue) ? currentValue : "";
    setCustomValue(customDraft);
    setCustomMode(true);
  };

  const handleCustomInputChange = (event) => {
    const nextValue = event.target.value;
    setCustomValue(nextValue);
  };

  const handleAddCustom = () => {
    if (disabled) return;
    const nextValue = customValue.trim();
    if (!nextValue) return;
    const current = selectedRef.current;
    if (multiple && current.includes(nextValue)) {
      setCustomValue("");
      setCustomMode(false);
      return;
    }
    applySelection(multiple ? [...current, nextValue] : [nextValue]);
    setCustomValue("");
    setCustomMode(false);
  };

  const handleCustomKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleAddCustom();
    }
    if (e.key === "Escape") {
      setCustomMode(false);
      setCustomValue("");
      setOpen(false);
    }
  };

  useEffect(() => {
    if (customMode && customInputRef.current) customInputRef.current.focus();
  }, [customMode]);

  const isCustomValue = (item) => !options.includes(item);
  const triggerProps = {
    className: `ps-multimat-box ${open ? "focused" : ""}`,
    role: multiple ? "combobox" : "button",
    "aria-label": ariaLabelledBy ? undefined : ariaLabel,
    "aria-labelledby": ariaLabelledBy,
    "aria-expanded": open,
    "aria-haspopup": "listbox",
    tabIndex: disabled ? -1 : 0,
    onClick: toggleDropdown,
    onKeyDown: (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        toggleDropdown();
      }
      if (event.key === "Escape" && open) {
        setCustomMode(false);
        setCustomValue("");
        setOpen(false);
      }
    },
  };
  const triggerContent = (
    <>
      {displayedSelected.length === 0
        ? <span className="ps-multimat-placeholder">{placeholder}</span>
        : displayedSelected.map((item) => (
          <span key={item} className={`ps-chip ${isCustomValue(item) ? "ps-chip--custom" : ""}`}>
            {isCustomValue(item) && <span className="ps-chip-custom-icon"><Icons.Plus /></span>}
            {item}
            {multiple ? (
              <button type="button" className="ps-chip-remove" aria-label={`Quitar ${item}`} onClick={(event) => { event.stopPropagation(); remove(item); }}><Icons.X /></button>
            ) : (
              <span
                className="ps-chip-remove"
                role="button"
                tabIndex={disabled ? -1 : 0}
                aria-label={`Quitar ${item}`}
                onClick={(event) => { event.stopPropagation(); remove(item); }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    event.stopPropagation();
                    remove(item);
                  }
                }}
              ><Icons.X /></span>
            )}
          </span>
        ))
      }
      <span className="ps-multimat-arrow"><Icons.ChevronDown /></span>
    </>
  );

  return (
    <div className={`ps-multimat${disabled ? " ps-multimat--disabled" : ""}`} ref={ref}>
      {multiple ? <div {...triggerProps}>{triggerContent}</div> : <button type="button" disabled={disabled} {...triggerProps}>{triggerContent}</button>}

      {open && !disabled && (
        <div className="ps-multimat-dropdown" role="listbox" aria-label={listboxLabel} aria-multiselectable={multiple ? "true" : undefined} onPointerDown={(event) => event.stopPropagation()} onKeyDown={(event) => { if (event.key === "Escape") { setCustomMode(false); setCustomValue(""); setOpen(false); } }}>
          {!customMode ? (
            <button type="button" className="ps-multimat-option ps-multimat-add" onClick={openCustomMode}>
              <span className="ps-multimat-add-icon"><Icons.Plus /></span>
              {customActionLabel}
            </button>
          ) : (
            <div className="ps-multimat-custom-form">
              <input
                ref={customInputRef}
                className="ps-multimat-custom-input"
                placeholder={customInputPlaceholder}
                aria-label={customInputAriaLabel}
                value={customValue}
                onChange={handleCustomInputChange}
                onKeyDown={handleCustomKeyDown}
              />
              <button type="button" className="ps-multimat-custom-btn" onClick={handleAddCustom} disabled={!customValue.trim()}>
                Agregar
              </button>
            </div>
          )}

          <div className="ps-multimat-divider" />

          {options.length === 0 ? (
            <div className="ps-multimat-option ps-multimat-empty">{emptyMessage}</div>
          ) : (
            options.map((option) => (
              <CatalogOption key={option} selected={selectedValues.includes(option)} onClick={() => selectOption(option)}>{option}</CatalogOption>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export function MultiMaterialSelector({ selected = [], onChange, options = [], disabled = false, ariaLabel = "Materiales", ariaLabelledBy }) {
  return (
    <CatalogSelector
      value={selected}
      onChange={onChange}
      options={options}
      multiple
      disabled={disabled}
      ariaLabel={ariaLabel}
      ariaLabelledBy={ariaLabelledBy}
      placeholder="Seleccionar materiales..."
      listboxLabel="Materiales disponibles"
      customActionLabel="Agregar material personalizado"
      customInputPlaceholder="Escribe el nombre del material..."
      customInputAriaLabel="Material personalizado"
    />
  );
}

export function TerminationSelector({ value = "", onChange, options = [], disabled = false, ariaLabel = "Terminación", ariaLabelledBy, emptyMessage = "Sin terminaciones disponibles" }) {
  return (
    <CatalogSelector
      value={value}
      onChange={onChange}
      options={options}
      disabled={disabled}
      ariaLabel={ariaLabel}
      ariaLabelledBy={ariaLabelledBy}
      placeholder="Seleccionar terminación"
      listboxLabel="Terminaciones disponibles"
      emptyMessage={emptyMessage}
      customActionLabel="Agregar terminación personalizada"
      customInputPlaceholder="Describe la terminación personalizada..."
      customInputAriaLabel="Terminación personalizada"
    />
  );
}

export function ProductionFileSpecifications({
  areaCode,
  materialNames = [],
  terminationName = "",
  onAreaChange,
  onMaterialsChange,
  onTerminationChange,
  onAreaSpecificationsChange,
  catalog = {},
  isError = false,
  areaDisabled = false,
  materialsDisabled = false,
  terminationDisabled = false,
}) {
  const areaLabelId = useId();
  const materialsLabelId = useId();
  const terminationLabelId = useId();
  const materialOptions = catalog.materials?.[areaCode] || [];
  const terminationOptions = catalog.terminations?.[areaCode] || [];

  return (
    <div className="production-file-meta ps-production-file-fields">
      <label className="production-file-field">
        <span id={areaLabelId} className="production-file-field-label">Área de producción</span>
        <ProductionAreaSelect
          value={areaCode}
          isError={isError && !areaCode}
          disabled={areaDisabled}
          ariaLabelledBy={areaLabelId}
          onChange={(nextArea) => {
            const nextMaterialOptions = catalog.materials?.[nextArea] || [];
            const nextTerminationOptions = catalog.terminations?.[nextArea] || [];
            const nextMaterials = (materialNames || []).filter((name) => (
              !materialOptions.includes(name) || nextMaterialOptions.includes(name)
            ));
            const nextTermination = (
              terminationOptions.includes(terminationName) && !nextTerminationOptions.includes(terminationName)
                ? ""
                : terminationName
            );
            if (onAreaSpecificationsChange) {
              onAreaSpecificationsChange({ areaCode: nextArea, materialNames: nextMaterials, terminationName: nextTermination });
              return;
            }
            onAreaChange(nextArea);
            onMaterialsChange(nextMaterials);
            onTerminationChange(nextTermination);
          }}
        />
      </label>
      <div className="production-file-field">
        <span id={materialsLabelId} className="production-file-field-label">Materiales</span>
        <MultiMaterialSelector selected={materialNames} onChange={onMaterialsChange} options={materialOptions} disabled={materialsDisabled} ariaLabelledBy={materialsLabelId} />
      </div>
      <div className="production-file-field">
        <span id={terminationLabelId} className="production-file-field-label">Terminación</span>
        <TerminationSelector value={terminationName} onChange={onTerminationChange} options={terminationOptions} disabled={terminationDisabled} ariaLabelledBy={terminationLabelId} />
      </div>
    </div>
  );
}

export function ProductionFileDetailsModal({
  open,
  fileName,
  value,
  onClose,
  onSave,
  saving = false,
  orderId = null,
  fileKey = "",
  lockArea = false,
  designerMode = false,
  renderExtraFields,
  overlayClassName = "ps-file-details-overlay",
}) {
  const [draft, setDraft] = useState(value || {});
  const [errors, setErrors] = useState({});
  const productionAreaLabelId = useId();
  const incomingValueRef = useRef(value);

  useEffect(() => {
    incomingValueRef.current = value;
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const incomingValue = incomingValueRef.current;
    setDraft({
      publicLabel: incomingValue?.publicLabel || "",
      areaCode: incomingValue?.areaCode || "",
    });
    setErrors({});
  }, [open, fileKey]);

  const update = (key, nextValue) => setDraft((current) => ({ ...current, [key]: nextValue }));
  const handleSave = async () => {
    const nextErrors = {};
    if (!draft.publicLabel?.trim()) nextErrors.publicLabel = "Indica el nombre visible en seguimiento.";
    if (!draft.areaCode) nextErrors.areaCode = "Selecciona el área de producción.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    try {
      const details = {
        publicLabel: draft.publicLabel.trim(),
        areaCode: draft.areaCode,
      };
      await onSave?.(details);
      onClose?.();
    } catch (error) {
      setErrors({ form: error?.message || "No se pudieron guardar los detalles del archivo." });
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Detalles: ${fileName || "archivo"}`}
      hideStripe
      className="ps-file-details-modal ps-modal-form-visual"
      overlayClassName={overlayClassName}
      headerContent={
        <>
          {orderId && <span className="ps-file-details-order-code">#{String(orderId).slice(0, 8).toUpperCase()}</span>}
          <h3 className="ps-file-details-title">Detalles de Archivo</h3>
        </>
      }
    >
      <div className="ps-file-details-content">
        {errors.form && <p className="ps-form-error-banner" role="alert">{errors.form}</p>}
        <Field label="Nombre visible en seguimiento" required error={errors.publicLabel}>
          <TrackingNameCombobox
            value={draft.publicLabel || ""}
            onChange={(value) => update("publicLabel", value)}
            disabled={saving}
          />
        </Field>
        {designerMode ? (
          <div className="production-file-meta ps-production-file-fields">
            <label className="production-file-field">
              <span id={productionAreaLabelId} className="production-file-field-label">Área de producción</span>
              <ProductionAreaSelect
                value={draft.areaCode}
                isError={Boolean(errors.areaCode)}
                disabled={!draft.publicLabel?.trim() || lockArea}
                ariaLabelledBy={productionAreaLabelId}
                onChange={(value) => update("areaCode", value)}
              />
            </label>
          </div>
        ) : (
          <div className="production-file-meta ps-production-file-fields">
            <label className="production-file-field">
              <span id={productionAreaLabelId} className="production-file-field-label">Área de producción</span>
              <ProductionAreaSelect
                value={draft.areaCode}
                isError={Boolean(errors.areaCode)}
                disabled={!draft.publicLabel?.trim() || lockArea}
                ariaLabelledBy={productionAreaLabelId}
                onChange={(value) => update("areaCode", value)}
              />
            </label>
          </div>
        )}
        {errors.areaCode && (
          <p className="ps-field-error-message" role="alert">
            {errors.areaCode}
          </p>
        )}
        {renderExtraFields?.({ areaCode: draft.areaCode })}
        <div className="ps-form-actions ps-file-details-actions">
          <button type="button" className="ps-btn-cancel ps-file-details-btn-cancel" onClick={onClose} disabled={saving}>Cancelar</button>
          <button type="button" className="ps-btn-submit ps-file-details-btn-save" onClick={handleSave} disabled={saving}>
            {saving ? (
              <><span className="ps-btn-spinner" /> Guardando...</>
            ) : (
              <><Icons.Check /> Guardar Detalles</>
            )}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export default function CreateOrderModal({
  open,
  onClose,
  onCreated,
  userId,
  productionCatalog = {},
  clients = [],
  clientsLoading = false,
  onClientSearch,
  onAddNewClient,
  clientToSelect = null,
  onClientToSelectConsumed,
  clientFieldDisabled = false,
  isSemiAdmin = false,
  creationMode = "seller",
  catalogError = "",
  onRetryCatalogs,
  // "designer": the Sales form with the Designer's look (stage 1B). Fields, rules and submission are unchanged.
  appearance = "default",
  // Owner decision 2026-12-16: Sales only creates internal-design orders. Even a design the client brings is
  // adjusted by Diseño, so the order is always "INTERNAL_DESING" and the design-type choice is hidden.
  internalDesignOnly = false,
  // Owner decision 2026-12-16: in Sales, Caja always assigns the invoice number, as it does for the Designer,
  // so the form hides the invoice field and sends invoice_assignment_mode "cashier".
  cashierInvoiceOnly = false,
  // Plan 20261216-ventas-crea-diseno-completa (owner decision 2026-12-16): Sales only picks the client, the order
  // type and, if the client shared it, the delivery date (empty means "Por definir"). The assigned designer adds
  // the work description, the Voucher and the reference images, so the form hides them and sends no description.
  salesMinimalCreate = false,
}) {
  const designerVoucherErrorId = useId().replace(/:/g, "");
  const fileInputRef = useRef(null);
  const previewInputRef = useRef(null);
  const refImagesInputRef = useRef(null);

  const [form, setForm] = useState(() => getInitialForm(creationMode, internalDesignOnly, cashierInvoiceOnly));
  const [clientLookupVisible, setClientLookupVisible] = useState(false);
  const [designerVoucherUrl, setDesignerVoucherUrl] = useState("");
  const [loadedDesignerVoucherFile, setLoadedDesignerVoucherFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [designerBusinessDateKey, setDesignerBusinessDateKey] = useState("");
  const [designerBusinessDateLoading, setDesignerBusinessDateLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const fieldErrorsRef = useRef(fieldErrors);
  fieldErrorsRef.current = fieldErrors;
  const [missingLabelIndices, setMissingLabelIndices] = useState([]);
  const [missingAreaIndices, setMissingAreaIndices] = useState([]);
  const [pendingDetailsIndices, setPendingDetailsIndices] = useState([]);
  const [detailsFileIndex, setDetailsFileIndex] = useState(null);
  const isDesignerCreate = creationMode === "designer";
  const designerVoucherFile = open && isDesignerCreate ? form.design_preview : null;
  const designerVoucherImageLoaded = Boolean(designerVoucherFile && loadedDesignerVoucherFile === designerVoucherFile);
  const designerMissingRequirements = [];

  if (isDesignerCreate) {
    if (!form.client_id || !form.client_name.trim() || !form.client_phone.trim()) {
      designerMissingRequirements.push("cliente");
    }
    if (!form.description.trim()) designerMissingRequirements.push("descripción");
    if (!form.order_type) designerMissingRequirements.push("tipo de orden");

    const deliveryDateReady = Boolean(form.indefinido) || (
      Boolean(designerBusinessDateKey)
      && Boolean(form.delivery_date)
      && isValidDateKey(form.delivery_date)
      && !isDeliveryDateBeforeBusinessDate(form.delivery_date, designerBusinessDateKey)
    );
    if (!deliveryDateReady) designerMissingRequirements.push("fecha de entrega o Por definir");
    if (!form.design_preview) designerMissingRequirements.push("Voucher");
  }
  // Sales with the Designer's look shows the same "Falta: …" line in the footer. Validation on submit is unchanged.
  const salesDesignerLook = !isDesignerCreate && appearance === "designer";
  const salesMissingRequirements = [];
  if (salesDesignerLook) {
    if (!form.client_id || !form.client_name.trim() || !form.client_phone.trim()) salesMissingRequirements.push("cliente");
    if (form.invoice_assignment_mode !== "cashier" && !form.invoice_number.trim()) salesMissingRequirements.push("número de facturación");
    if (!salesMinimalCreate && !form.description.trim()) salesMissingRequirements.push("descripción");
    if (!form.order_type) salesMissingRequirements.push("tipo de orden");
    if (!form.design_type) salesMissingRequirements.push("tipo de diseño");
    if (!salesMinimalCreate && !form.indefinido && !form.delivery_date) salesMissingRequirements.push("fecha de entrega o Por definir");
    if (form.design_type === "EXTERNAL_DESING") {
      if (form.design_files.length === 0) salesMissingRequirements.push("archivos de diseño");
      if (!form.design_preview) salesMissingRequirements.push("imagen de orden de trabajo");
    }
  }
  const designerRequirementsReady = designerMissingRequirements.length === 0
    && !designerBusinessDateLoading
    && Boolean(designerBusinessDateKey);

  useEffect(() => {
    setLoadedDesignerVoucherFile(null);
    if (!designerVoucherFile) {
      setDesignerVoucherUrl("");
      return undefined;
    }
    const url = URL.createObjectURL(designerVoucherFile);
    setDesignerVoucherUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [designerVoucherFile]);
  // A retry after an uncertain network response must address the same command.
  const createRequestIdRef = useRef(null);
  const businessDateRequestRef = useRef(0);

  const loadDesignerBusinessDate = useCallback(async () => {
    const requestId = ++businessDateRequestRef.current;
    setDesignerBusinessDateLoading(true);
    setDesignerBusinessDateKey("");
    try {
      const { data, error: dateError } = await supabase.rpc("designer_get_business_date");
      if (dateError || !isValidDateKey(data)) throw new Error("BUSINESS_DATE_UNAVAILABLE");
      if (requestId === businessDateRequestRef.current) {
        setDesignerBusinessDateKey(data);
        setError("");
      }
      return data;
    } catch {
      if (requestId === businessDateRequestRef.current) {
        setDesignerBusinessDateKey("");
        setError("No se pudo consultar la fecha de entrega. Revisa la conexión e inténtalo de nuevo.");
      }
      return null;
    } finally {
      if (requestId === businessDateRequestRef.current) setDesignerBusinessDateLoading(false);
    }
  }, []);

  const resetForm = useCallback(() => {
    clearOrderDraft(userId);
    createRequestIdRef.current = null;
    setForm(getInitialForm(creationMode, internalDesignOnly, cashierInvoiceOnly));
    setError("");
    setFieldErrors({});
    setMissingLabelIndices([]);
    setMissingAreaIndices([]);
    setPendingDetailsIndices([]);
    setDetailsFileIndex(null);
  }, [creationMode, userId, internalDesignOnly, cashierInvoiceOnly]);

  useEffect(() => {
    if (!open) resetForm();
  }, [open, resetForm]);

  useEffect(() => {
    if (!open || !isDesignerCreate) {
      businessDateRequestRef.current += 1;
      setDesignerBusinessDateKey("");
      setDesignerBusinessDateLoading(false);
      return;
    }
    loadDesignerBusinessDate();
    return () => { businessDateRequestRef.current += 1; };
  }, [isDesignerCreate, loadDesignerBusinessDate, open]);

  const set = (key, value) => {
    setForm(previous => ({ ...previous, [key]: value }));
    const errorKey = key === "indefinido" ? "delivery_date" : key;
    if (fieldErrors[errorKey]) {
      setFieldErrors(previous => {
        const next = { ...previous };
        delete next[errorKey];
        return next;
      });
      setError("");
    }
  };

  const handleDesignerClientQueryChange = (query) => {
    setForm(previous => ({ ...previous, client_id: null, client_name: query, client_phone: "" }));
    const hadClientError = Boolean(fieldErrors.client_id || fieldErrors.client_name || fieldErrors.client_phone);
    setFieldErrors(previous => {
      const next = { ...previous };
      delete next.client_id;
      delete next.client_name;
      delete next.client_phone;
      return next;
    });
    if (hadClientError) setError("");
  };

  const applySelectedClient = useCallback((client) => {
    if (!client) {
      setForm(previous => ({ ...previous, ...getSelectedClientOrderFields(null) }));
      return;
    }

    const fields = getSelectedClientOrderFields(client, "client_phone");
    if (fields.client_phone) fields.client_phone = formatPhone(fields.client_phone);

    setForm(previous => ({ ...previous, ...fields }));
    const hadClientError = Boolean(
      fieldErrorsRef.current.client_id
      || fieldErrorsRef.current.client_name
      || fieldErrorsRef.current.client_phone
    );
    setFieldErrors(previous => {
      const next = { ...previous };
      delete next.client_id;
      delete next.client_name;
      delete next.client_phone;
      return next;
    });
    if (hadClientError) setError("");
  }, []);

  useEffect(() => {
    if (!open || !clientToSelect?.id) return;
    applySelectedClient(clientToSelect);
    onClientToSelectConsumed?.();
  }, [applySelectedClient, clientToSelect, onClientToSelectConsumed, open]);

  const validateForm = (businessDateKey) => {
    const errors = {};
    if (!form.client_id) {
      errors.client_id = "Debes seleccionar un cliente registrado.";
    }
    if (!form.client_name.trim()) {
      errors.client_name = "Selecciona un cliente registrado para completar el nombre.";
    }
    if (!form.client_phone.trim()) {
      errors.client_phone = "Selecciona un cliente registrado con telefono.";
    }
    if (!salesMinimalCreate && !form.description.trim()) {
      errors.description = "La descripción del trabajo es requerida.";
    }
    if (!form.order_type) {
      errors.order_type = "Selecciona el tipo de orden.";
    }
    if (!form.design_type) {
      errors.design_type = "Indica si el diseño es interno o externo.";
    }
    if (form.invoice_assignment_mode !== "cashier" && !form.invoice_number.trim()) {
      errors.invoice_number = "El número de facturación es requerido.";
    }
    if (!salesMinimalCreate && !form.indefinido && !form.delivery_date) {
      errors.delivery_date = "Selecciona una fecha de entrega o marca 'Por definir'.";
    }
    if (isDesignerCreate && !form.indefinido && form.delivery_date && !isValidDateKey(form.delivery_date)) {
      errors.delivery_date = "La fecha de entrega no es válida. Selecciona otra fecha o marca 'Por definir'.";
    }
    if (!form.indefinido && (isDesignerCreate
      ? isDeliveryDateBeforeBusinessDate(form.delivery_date, businessDateKey)
      : isDeliveryDateInPast(form.delivery_date))) {
      errors.delivery_date = "La fecha de entrega no puede ser anterior a hoy.";
    }
    if (form.design_type === "EXTERNAL_DESING" && form.design_files.length === 0) {
      errors.design_files = "Debe subir al menos un archivo de diseño.";
    }
    if (form.design_type === "EXTERNAL_DESING" && form.design_files.length > 0) {
      const missingAreas = form.design_file_areas
        .map((area, index) => (!area ? index : -1))
        .filter(index => index !== -1);
      const missingLabels = form.design_file_labels
        .map((label, index) => (!label?.trim() ? index : -1))
        .filter(index => index !== -1);

      setMissingAreaIndices(missingAreas);
      setMissingLabelIndices(missingLabels);

      const messages = [];
      if (missingAreas.length > 0) messages.push("un tipo de producción");
      if (missingLabels.length > 0) messages.push("un nombre de representación");
      if (messages.length > 0) {
        errors.design_files = `Cada archivo debe tener ${messages.join(" y ")}.`;
      }
    } else {
      setMissingAreaIndices([]);
      setMissingLabelIndices([]);
    }
    if ((isDesignerCreate || form.design_type === "EXTERNAL_DESING") && !form.design_preview) {
      errors.design_preview = isDesignerCreate
        ? "Debes adjuntar el Voucher de la orden."
        : "Debe agregar una imagen de orden de trabajo.";
    }

    return errors;
  };

  const handleSubmit = async () => {
    let businessDateKey = designerBusinessDateKey;
    if (isDesignerCreate) {
      businessDateKey = await loadDesignerBusinessDate();
      if (!businessDateKey) return;
    }
    const errors = validateForm(businessDateKey);

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setError(isDesignerCreate
        ? "Revisa los campos marcados en rojo e inténtalo de nuevo."
        : "Por favor, corrige los errores en el formulario.");
      requestAnimationFrame(() => {
        const el = document.querySelector(isDesignerCreate || appearance === "designer"
          ? ".pd-create-order-modal .ps-field-error"
          : ".ps-field-error");
        el?.scrollIntoView?.({ behavior: "smooth", block: "center" });
        if (errors.client_id || errors.client_name || errors.client_phone) {
          document.querySelector(isDesignerCreate || appearance === "designer" ? '[aria-label="Cliente"]' : '[aria-label="Cliente registrado"]')?.focus();
        } else {
          el?.querySelector('input:not([type="file"]), textarea, [role="radio"], [role="button"]')?.focus();
        }
      });
      return;
    }

    setLoading(true);
    setError("");
    setFieldErrors({});
    setMissingLabelIndices([]);
    setMissingAreaIndices([]);

    try {
      await (async () => {
        const nextIndefinido = form.indefinido || !form.delivery_date;
        const orderId = createRequestIdRef.current || crypto.randomUUID();
        createRequestIdRef.current = orderId;

        let fileUrls = [];
        let previewUrl = null;
        let refImageUrls = [];
        const preorderAssets = [];
        const uploadedUrls = [];
        const leaveUploadedUrlsForReconciliation = () => Promise.resolve();

        if (form.design_preview || (!isDesignerCreate && (form.design_files.length > 0 || form.reference_images.length > 0))) {
          // Design files, preview and reference images are independent, so they
          // upload at the same time instead of one after another.
          const uploadDesignFiles = async () => {
          try {
            await mapWithConcurrency(form.design_files, 3, async (file, i) => {
              const fileName = buildStorageSafeFileName(file, `${i}-`);
              const uploadedAsset = await uploadOrderAsset({
                bucket: "order-docs",
                path: `orders/${orderId}/files/${fileName}`,
                file,
                deferR2Binding: true,
              });

              if (typeof uploadedAsset === "string" && uploadedAsset) {
                fileUrls[i] = uploadedAsset;
                uploadedUrls.push({ bucket: "order-docs", url: uploadedAsset });
              } else if (uploadedAsset?.preorder) {
                preorderAssets.push({ target: "design", index: i, descriptor: uploadedAsset });
                const preorder = uploadedAsset.preorder;
                fileUrls[i] = preorder?.provider === "supabase"
                  ? `supabase://${preorder.bucket}/${preorder.objectKey}`
                  : preorder?.bucket && preorder?.objectKey
                    ? `r2://${preorder.bucket}/${preorder.objectKey}`
                    : null;
              }
            });
          } catch (error) {
            await leaveUploadedUrlsForReconciliation();
            console.error("No se pudieron subir los archivos de diseño", {
              stage: error?.stage || "unknown",
              provider: error?.provider || "unknown",
              status: error?.status || null,
              code: error?.code || "UPLOAD_FAILED",
            });
            throw new Error(error?.message || "No se pudieron subir los archivos de diseño. Inténtalo nuevamente.");
          }
          };

          const uploadPreview = async () => {
            if (!form.design_preview) return;
            try {
              const fileName = buildStorageSafeFileName(form.design_preview, "preview-");
              const uploadedPreview = await uploadOrderAsset({
                bucket: "order-previews",
                path: `orders/${orderId}/preview/${fileName}`,
                file: form.design_preview,
                deferR2Binding: true,
              });
              if (typeof uploadedPreview === "string" && uploadedPreview) {
                previewUrl = uploadedPreview;
                uploadedUrls.push({ bucket: "order-previews", url: previewUrl });
              } else if (uploadedPreview?.preorder) {
                const preorder = uploadedPreview.preorder;
                previewUrl = preorder?.provider === "supabase"
                  ? `supabase://${preorder.bucket}/${preorder.objectKey}`
                  : preorder?.bucket && preorder?.objectKey
                    ? `r2://${preorder.bucket}/${preorder.objectKey}`
                    : null;
                preorderAssets.push({ target: "preview", descriptor: uploadedPreview });
              }
            } catch (err) {
              console.error("Preview upload failed:", err);
              await leaveUploadedUrlsForReconciliation();
              if (isServerSideError(err) || isTechnicalMessage(err?.message)) {
                // Un fallo del servidor no es culpa del archivo: no sugerir revisar formato o tamano.
                throw new Error(toUserMessage(err, "No se pudo subir el archivo por un problema del servicio. Inténtalo de nuevo en unos minutos.", { context: "subir-voucher" }).message);
              }
              const message = err?.message || "";
              if (/mime type/i.test(message)) {
                throw new Error("Formato de imagen no soportado para la previsualización. Usa JPG, PNG, WebP, SVG o PDF.");
              }
              if (/size|grande|large/i.test(message)) {
                throw new Error("La imagen de previsualización es demasiado grande. Máximo 10MB.");
              }
              throw new Error(isDesignerCreate
                ? "No se pudo subir el Voucher. Verifica el formato y el tamaño e inténtalo nuevamente."
                : "Error al subir la imagen de previsualización. Verifica el formato y el tamaño.");
            }
          };

          const uploadRefs = async () => {
            if (form.reference_images.length === 0) return;
            try {
              const validation = validateReferenceImages(form.reference_images);
              if (!validation.valid) {
                throw new Error(validation.errors.join(". "));
              }
              for (let i = 0; i < form.reference_images.length; i += 1) {
                const file = await compressImage(form.reference_images[i]);
                const fileName = buildStorageSafeFileName(file, `ref-${i}-`);
                const uploadedAsset = await uploadOrderAsset({
                  bucket: "order-docs",
                  path: `orders/${orderId}/ref-images/${fileName}`,
                  file,
                  deferR2Binding: true,
                });
                if (typeof uploadedAsset === "string" && uploadedAsset) {
                  refImageUrls[i] = uploadedAsset;
                  uploadedUrls.push({ bucket: "order-docs", url: uploadedAsset });
                } else if (uploadedAsset?.preorder) {
                  preorderAssets.push({ target: "reference", index: i, descriptor: uploadedAsset });
                  const preorder = uploadedAsset.preorder;
                  refImageUrls[i] = preorder?.provider === "supabase"
                    ? `supabase://${preorder.bucket}/${preorder.objectKey}`
                    : preorder?.bucket && preorder?.objectKey
                      ? `r2://${preorder.bucket}/${preorder.objectKey}`
                      : null;
                }
              }
            } catch {
              await leaveUploadedUrlsForReconciliation();
              throw new Error("Error al subir las imágenes de referencia. Verifica que no sean demasiado grandes.");
            }
          };

          await Promise.all([uploadDesignFiles(), uploadPreview(), uploadRefs()]);
        }

        const payload = {
          id: orderId,
          client_id: form.client_id,
          client_name: form.client_name.trim(),
          client_contact: form.client_phone.trim() || null,
          invoice_number: form.invoice_number.trim(),
          invoice_assignment_mode: creationMode === "designer" || cashierInvoiceOnly
            ? "cashier"
            : (form.invoice_assignment_mode === "cashier" ? "cashier" : "seller"),
          description: salesMinimalCreate ? null : form.description.trim(),
          material: "",
          termination_type: null,
          order_type: form.order_type,
          order_design_type: form.design_type,
          delivery_date: nextIndefinido ? null : (form.delivery_date || null),
          status: creationMode === "designer" ? ORDER_STATUS.IN_DESIGN : ORDER_STATUS.PENDING,
          payment_status: "Pending_Payment",
          seller_id: creationMode === "designer" ? null : userId,
          created_by: userId,
        };

        if (isDesignerCreate && !previewUrl) {
          throw new Error("No se pudo preparar el Voucher. Intenta subirlo nuevamente.");
        }
        if (previewUrl) payload.preview_image = previewUrl;
        if (refImageUrls.length > 0) payload.reference_images = serializeReferenceImages(refImageUrls);

        // R2 preorder records are intentionally bound only after the command
        // returns an order id. The SQL command keeps order + file metadata atomic;
        // a failed/uncertain bind is retained for reconciliation rather than deleted.
        const productionRows = buildProductionFileRows({
          orderId,
          urls: fileUrls.filter(Boolean),
          files: form.design_files.filter((_, index) => Boolean(fileUrls[index])),
          areaCodes: form.design_file_areas.filter((_, index) => Boolean(fileUrls[index])),
          publicLabels: form.design_file_labels.filter((_, index) => Boolean(fileUrls[index])),
          materialNames: form.design_file_materials.filter((_, index) => Boolean(fileUrls[index])),
          terminationNames: form.design_file_terminations.filter((_, index) => Boolean(fileUrls[index])),
          userId,
        });
        payload.order_file_url = fileUrls.length > 0 ? JSON.stringify(fileUrls.filter(Boolean)) : null;
        const createCommand = isSemiAdmin
          ? "semi_admin_create_order_with_client"
          : creationMode === "designer"
            ? "designer_create_order_with_voucher"
            : "create_seller_order_with_file_specifications";
        const { data: createdOrder, error: createError } = await supabase.rpc(createCommand, {
          p_idempotency_key: orderId,
          p_order: payload,
          ...(isSemiAdmin ? { p_client: null } : {}),
          p_production_files: productionRows,
          p_asset_refs: preorderAssets.map((asset) => ({
            ...(asset.descriptor?.preorder || asset.descriptor),
            target: asset.target,
          })),
        });
        if (createError || !createdOrder) {
          await leaveUploadedUrlsForReconciliation();
          throw new Error(createError?.message || "No se pudo crear la orden. Intenta nuevamente.");
        }

        if (preorderAssets.length > 0) {
          preorderAssets.forEach((asset) => {
            const descriptor = asset.descriptor?.preorder || asset.descriptor;
            const url = descriptor?.bucket && descriptor?.objectKey
              ? `${descriptor?.provider === "supabase" ? "supabase" : "r2"}://${descriptor.bucket}/${descriptor.objectKey}`
              : null;
            if (asset.target === "design") fileUrls[asset.index] = url;
            if (asset.target === "reference") refImageUrls[asset.index] = url;
          });
        }
      })();

      handleClose();
      onCreated?.();
    } catch (err) {
      setError(toUserMessage(err, "No se pudo crear la orden. Inténtalo de nuevo en unos minutos.", { context: "crear-orden" }).message);
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const selectedDetailsFile = detailsFileIndex === null ? null : form.design_files[detailsFileIndex];

  const designFilesPreview = (
    <>
        {form.design_type === "EXTERNAL_DESING" && (
          <>
            <div className="col-full">
              <Field label="Archivos de diseño" required error={fieldErrors.design_files} hint="Sube los archivos de diseño del cliente (obligatorio)">
                <FileUploadZone
                  mode="attachment"
                  multiple
                  inputRef={fileInputRef}
                  buttonLabel="Subir archivos"
                  hint="Archivos del diseño (PDF, AI, PNG, JPG...)"
                  onFilesAccepted={(files) => {
                    const firstNewFileIndex = form.design_files.length;
                    set("design_files", [...form.design_files, ...files]);
                    set("design_file_areas", [...form.design_file_areas, ...files.map(() => "")]);
                    set("design_file_labels", [...form.design_file_labels, ...files.map(() => "")]);
                    set("design_file_materials", [...form.design_file_materials, ...files.map(() => [])]);
                    set("design_file_terminations", [...form.design_file_terminations, ...files.map(() => "")]);
                    setPendingDetailsIndices((previous) => [
                      ...previous,
                      ...files.map((_, offset) => firstNewFileIndex + offset),
                    ]);
                    setPendingDetailsIndices((previous) => previous.filter((index) => index !== firstNewFileIndex));
                    setDetailsFileIndex(firstNewFileIndex);
                    setFieldErrors(previous => ({ ...previous, design_files: "" }));
                  }}
                />
                {form.design_files.length > 0 && (
                  <div className="ps-files-list ps-files-list-designer">
                    {form.design_files.map((file, index) => {
                      const isComplete = isProductionFileDetailsComplete({
                        publicLabel: form.design_file_labels[index],
                        areaCode: form.design_file_areas[index],
                      });
                      const actionLabel = isComplete ? "Editar" : "Detalles";
                      const actionName = `${actionLabel} ${isComplete ? "detalles de" : "de"} ${file.name}`;
                      return (
                      <div key={`${file.name}-${index}`} className={missingLabelIndices.includes(index) || missingAreaIndices.includes(index) ? "ps-file-missing" : ""}>
                        <FileCard
                          name={file.name}
                          referenceName={form.design_file_labels[index]}
                          nameTitle={String(form.design_file_labels[index] ?? "").trim() || undefined}
                          secondaryText={formatFileSize(file.size)}
                          detailText={form.design_file_labels[index] ? `Seguimiento: ${form.design_file_labels[index]}` : "Seguimiento pendiente"}
                          actions={[{
                            title: actionName,
                            ariaLabel: actionName,
                            label: actionLabel,
                            icon: <Icons.Edit />,
                            attention: pendingDetailsIndices.includes(index),
                            onClick: () => {
                              setPendingDetailsIndices((previous) => previous.filter((pendingIndex) => pendingIndex !== index));
                              setDetailsFileIndex(index);
                            },
                          }]}
                          removeIcon={<Icons.Trash />}
                          removeTitle={`Eliminar ${file.name}`}
                          onRemove={() => {
                            setPendingDetailsIndices((previous) => previous
                              .filter((pendingIndex) => pendingIndex !== index)
                              .map((pendingIndex) => (pendingIndex > index ? pendingIndex - 1 : pendingIndex)));
                            set("design_files", form.design_files.filter((_, currentIndex) => currentIndex !== index));
                            set("design_file_areas", form.design_file_areas.filter((_, currentIndex) => currentIndex !== index));
                            set("design_file_labels", form.design_file_labels.filter((_, currentIndex) => currentIndex !== index));
                            set("design_file_materials", form.design_file_materials.filter((_, currentIndex) => currentIndex !== index));
                            set("design_file_terminations", form.design_file_terminations.filter((_, currentIndex) => currentIndex !== index));
                          }}
                        />
                      </div>
                      );
                    })}
                  </div>
                )}
              </Field>
            </div>

            <div className="col-full">
              <Field label="Imagen de orden de trabajo" required error={fieldErrors.design_preview} hint="Imagen de orden de trabajo obligatoria">
                {!form.design_preview ? (
                  <FileUploadZone
                    mode="image"
                    replaceMode
                    inputRef={previewInputRef}
                    buttonLabel="Subir imagen de orden de trabajo"
                    hint="Subir imagen de orden de trabajo (PNG, JPG...)"
                    onFilesAccepted={([file]) => {
                      setFieldErrors(previous => ({ ...previous, design_preview: "" }));
                      set("design_preview", file);
                    }}
                  />
                ) : (
                  <div className="ps-preview-showcase">
                    <FileUploadZone
                      mode="image"
                      replaceMode
                      inputRef={previewInputRef}
                      className="file-upload-zone--hidden-picker"
                      buttonLabel="Cambiar imagen de orden de trabajo"
                      onFilesAccepted={([file]) => {
                        setFieldErrors(previous => ({ ...previous, design_preview: "" }));
                        set("design_preview", file);
                      }}
                    />
                    <div className="ps-preview-card">
                      <img src={URL.createObjectURL(form.design_preview)} alt="Imagen de orden de trabajo" className="ps-preview-img-main" />
                      <div className="ps-preview-card-overlay">
                        <span className="ps-preview-card-label">Imagen de orden de trabajo</span>
                        <div className="ps-preview-card-actions">
                          <button className="ps-preview-change-btn" onClick={() => previewInputRef.current?.click()}>Cambiar imagen de orden de trabajo</button>
                          <button className="ps-preview-del-btn" onClick={() => set("design_preview", null)}><Icons.Trash /></button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </Field>
            </div>
          </>
        )}


    </>
  );
  const referenceImages = (
    <>
        <div className="col-full">
          <Field label="Imágenes de referencia" hint="Sube imágenes de referencia para la orden (opcional)">
            <FileUploadZone
              mode="image"
              multiple
              inputRef={refImagesInputRef}
              maxFiles={REF_IMAGE_CONFIG.MAX_COUNT}
              existingCount={form.reference_images.length}
              buttonLabel="Subir imágenes"
              hint="Imágenes de referencia (Máx 3, 20MB c/u. Soporta JPG, PNG, WebP, GIF, HEIC y HEIF)"
              {...(appearance === "designer" ? {
                // Same drop zone as the Designer's Voucher: paste, drag or double-click.
                className: "file-upload-zone--designer-voucher",
                doubleClickToSelect: true,
                "aria-label": "Imágenes de referencia. Pega (Ctrl+V) o arrastra imágenes aquí. Doble clic para elegir archivos. Máximo 3, 20 MB cada una.",
                children: (
                  <>
                    <img src="/images/designer-voucher-upload.png" alt="" draggable="false" className="pd-voucher-upload-illustration" />
                    <span className="pd-voucher-upload-copy">Pega (Ctrl+V) o arrastra imágenes de referencia</span>
                    <span className="pd-voucher-upload-details">JPG, PNG, WebP, GIF, HEIC o HEIF · máx. 3 de 20 MB · doble clic para elegir</span>
                  </>
                ),
              } : {})}
              onFilesAccepted={async (rawFiles, { showError }) => {
                const validFiles = [];
                const errors = [];
                for (const file of rawFiles) {
                  const result = await canDecodeAsImage(file);
                  if (result.valid) {
                    validFiles.push(file);
                  } else {
                    errors.push(`"${file.name}": ${result.error}`);
                  }
                }
                const combined = [...form.reference_images, ...validFiles];
                const validation = validateReferenceImages(combined);
                const message = [
                  ...errors,
                  ...(!validation.valid ? validation.errors : []),
                ].join(". ");
                if (message) {
                  showError(message);
                }
                if (!validation.valid) {
                  return;
                }
                setFieldErrors(previous => {
                  const next = { ...previous };
                  delete next.reference_images;
                  return next;
                });
                set("reference_images", combined);
              }}
            />
            {form.reference_images.length > 0 && (
              <div className="ps-files-list">
                {form.reference_images.map((file, index) => (
                  <div key={`${file.name}-${index}`} className="ps-file-item">
                    <img src={URL.createObjectURL(file)} alt={file.name} className="ps-ref-thumb" />
                    <span className="ps-file-name">{file.name}</span>
                    <button className="ps-file-remove" onClick={(event) => { event.stopPropagation(); set("reference_images", form.reference_images.filter((_, currentIndex) => currentIndex !== index)); }}>
                      <Icons.X />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Field>
        </div>

    </>
  );

  return (
    <>
    <Modal
      open={open}
      onClose={handleClose}
      title="Nueva Orden"
      wide={isDesignerCreate || (appearance === "designer" && !salesMinimalCreate)}
      stickyHeader
      hideStripe
      className={`ps-create-order-modal ps-modal-form-visual${isDesignerCreate || appearance === "designer" ? " pd-create-order-modal" : ""}`}
      bodyClassName={`client-focus-body${clientLookupVisible ? " is-client-focus-active" : ""}`}
      bodyOverlay={<div className="client-focus-overlay" aria-hidden="true" />}
      footerClassName={clientLookupVisible ? "is-client-focus-active" : ""}
      footer={(
        isDesignerCreate ? (
          <div className="pd-create-order-footer">
            <p className="pd-create-order-readiness" role="status" aria-live="polite">
              {designerMissingRequirements.length > 0
                ? `Falta: ${designerMissingRequirements.join(", ")}`
                : designerBusinessDateKey
                  ? "Todo listo para crear la orden."
                  : "Verificando la fecha de entrega…"}
            </p>
            <div className="ps-form-actions">
              <button className="ps-btn-cancel" onClick={handleClose}>Cancelar</button>
              <button className="ps-btn-submit" onClick={handleSubmit} disabled={loading || !designerRequirementsReady}>
                {loading ? (
                  <><span className="ps-btn-spinner" /> Guardando...</>
                ) : (
                  <><Icons.Plus aria-hidden="true" /> Crear orden</>
                )}
              </button>
            </div>
          </div>
        ) : appearance === "designer" ? (
          <div className="pd-create-order-footer">
            <p className="pd-create-order-readiness" role="status" aria-live="polite">
              {salesMissingRequirements.length > 0
                ? `Falta: ${salesMissingRequirements.join(", ")}`
                : "Todo listo para crear la orden."}
            </p>
            <div className="ps-form-actions">
              <button className="ps-btn-cancel" onClick={handleClose}>Cancelar</button>
              <button className="ps-btn-submit" onClick={handleSubmit} disabled={loading}>
                {loading ? (
                  <><span className="ps-btn-spinner" /> Guardando...</>
                ) : (
                  <><Icons.Plus aria-hidden="true" /> Crear orden</>
                )}
              </button>
            </div>
          </div>
        ) : (
          <div className="ps-form-actions">
            <button className="ps-btn-cancel" onClick={handleClose}>Cancelar</button>
            <button className="ps-btn-submit" onClick={handleSubmit} disabled={loading}>
              {loading ? (<><span className="ps-btn-spinner" /> Guardando...</>) : "Crear Orden"}
            </button>
          </div>
        )
      )}
    >
      {error && <div className="ps-form-error" role="alert">
        <span>{error}</span>
        {isDesignerCreate && !designerBusinessDateKey && <button type="button" className="ps-btn-cancel" onClick={loadDesignerBusinessDate} disabled={designerBusinessDateLoading}>Reintentar fecha</button>}
      </div>}
      {catalogError && (
        <div className="ps-form-error" role="alert">
          <span>{catalogError}</span>
          {onRetryCatalogs && <button type="button" className="ps-btn-cancel" onClick={onRetryCatalogs}>Reintentar</button>}
        </div>
      )}
      <OrderFormFields
        mode="create"
        creationMode={creationMode}
        values={form}
        minDeliveryDate={isDesignerCreate ? designerBusinessDateKey : getMinimumDeliveryDate()}
        deliveryDateDisabled={isDesignerCreate && !designerBusinessDateKey}
        deliveryDateLoading={isDesignerCreate && designerBusinessDateLoading}
        onChange={set}
        onSelectClient={applySelectedClient}
        onClientLookupVisibilityChange={setClientLookupVisible}
        onClientQueryChange={handleDesignerClientQueryChange}
        clients={clients}
        clientsLoading={clientsLoading}
        onClientSearch={onClientSearch}
        onAddNewClient={onAddNewClient}
        clientFieldDisabled={clientFieldDisabled}
        fieldErrors={fieldErrors}
        showClientDetails={!isDesignerCreate && appearance !== "designer"}
        showInvoiceNumber={!isDesignerCreate && !cashierInvoiceOnly}
        showDesignType={!isDesignerCreate && !internalDesignOnly}
        showDesignFilesPreview={!isDesignerCreate && !internalDesignOnly && form.design_type === "EXTERNAL_DESING"}
        showReferenceImages={!isDesignerCreate && !salesMinimalCreate}
        showDescription={!salesMinimalCreate}
        designerVoucher={isDesignerCreate ? (
          <Field
            label="Voucher"
            required
            error={fieldErrors.design_preview}
            errorId={designerVoucherErrorId}
          >
            <FileUploadZone
              mode="image"
              replaceMode
              doubleClickToSelect
              inputRef={previewInputRef}
              className={[
                "file-upload-zone--designer-voucher",
                designerVoucherFile ? "file-upload-zone--hidden-picker" : "",
              ].filter(Boolean).join(" ")}
              buttonLabel="Pega o arrastra tu voucher aquí"
              required={!designerVoucherFile}
              ariaInvalid={Boolean(fieldErrors.design_preview)}
              aria-describedby={fieldErrors.design_preview ? designerVoucherErrorId : undefined}
              aria-label="Voucher de la orden. Pega (Ctrl+V) o arrastra una imagen aquí. Doble clic para elegir un archivo. Formatos JPG, PNG, WebP, GIF, HEIC o HEIF; máximo 10 MB."
              onFilesAccepted={([file]) => {
                if (!file) return;
                setFieldErrors(previous => ({ ...previous, design_preview: "" }));
                if (fieldErrors.design_preview) setError("");
                set("design_preview", file);
              }}
            >
              <img src="/images/designer-voucher-upload.png" alt="" draggable="false" className="pd-voucher-upload-illustration" />
              <span className="pd-voucher-upload-copy">Pega (Ctrl+V) o arrastra tu voucher aquí</span>
              <span className="pd-voucher-upload-details">Imágenes JPG, PNG, WebP, GIF, HEIC o HEIF · máx. 10 MB · doble clic para elegir</span>
            </FileUploadZone>
            {designerVoucherFile && (
              <div className="ps-preview-card">
                <div className="pd-voucher-preview-stage" aria-busy={!designerVoucherImageLoaded}>
                  {!designerVoucherImageLoaded && (
                    <div className="pd-voucher-preview-skeleton" aria-hidden="true">
                      <span className="pd-voucher-skeleton-paper" />
                    </div>
                  )}
                  {designerVoucherUrl && (
                    <img
                      src={designerVoucherUrl}
                      alt="Voucher de la orden"
                      className={`ps-preview-img-main${designerVoucherImageLoaded ? " is-loaded" : ""}`}
                      onLoad={() => setLoadedDesignerVoucherFile(designerVoucherFile)}
                      onError={() => setLoadedDesignerVoucherFile(designerVoucherFile)}
                    />
                  )}
                </div>
                <div className="ps-preview-card-overlay">
                  <div className="ps-preview-card-actions">
                    <button type="button" className="ps-preview-change-btn" onClick={() => previewInputRef.current?.click()}>
                      <Icons.Refresh aria-hidden="true" />
                      Cambiar voucher
                    </button>
                    <button type="button" className="ps-preview-del-btn" aria-label="Eliminar Voucher" onClick={() => set("design_preview", null)}>
                      <Icons.Trash aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </Field>
        ) : null}
        designFilesPreview={designFilesPreview}
        referenceImages={referenceImages}
        appearance={appearance}
      />
    </Modal>
    <ProductionFileDetailsModal
      open={Boolean(selectedDetailsFile)}
      fileName={selectedDetailsFile?.name}
      fileKey={selectedDetailsFile ? `new-${detailsFileIndex}-${selectedDetailsFile.name}` : ""}
      value={selectedDetailsFile ? {
        publicLabel: form.design_file_labels[detailsFileIndex] || "",
        areaCode: form.design_file_areas[detailsFileIndex] || "",
      } : null}
      catalog={productionCatalog}
      onClose={() => setDetailsFileIndex(null)}
      onSave={async (details) => {
        const index = detailsFileIndex;
        if (index === null) return;
        set("design_file_labels", form.design_file_labels.map((label, currentIndex) => currentIndex === index ? details.publicLabel : label));
        set("design_file_areas", form.design_file_areas.map((area, currentIndex) => currentIndex === index ? details.areaCode : area));
        setMissingLabelIndices([]);
        setMissingAreaIndices([]);
        setFieldErrors(previous => ({ ...previous, design_files: "" }));
      }}
    />
    </>
  );
}
