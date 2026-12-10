import { useEffect, useMemo, useRef, useState } from "react";
import { validateReceiptFile, PAYMENT_RECEIPT_HINT } from "../../utils/receiptValidation";
import { PAYMENT_RECEIPT_ACCEPT } from "../../utils/fileValidation";
import { createSignedOrderAssetUrlFromStoredUrl } from "../../utils/uploadOrderAsset";
import { Icons } from "../../utils/icons";
import { PAYMENT_STATUS } from "../../utils/constants";
import FileUploadZone from "./FileUploadZone";
import { Modal } from "../orders/CreateOrderModal";
import "./PaymentFormModal.css";

export default function PaymentFormModal({
  open,
  order,
  loading = false,
  onClose,
  onConfirm,
  onAssignInvoiceCode,
  canAssignInvoiceCode = false,
  canManagePayment = true,
  correctionMode = false,
  productionPartialResolutionMode = false,
  hasVerifiedPaymentReceipt = false,
  showReceipt = true,
  nested = false,
  remoteOrderMissing = false,
}) {
  const orderId = order?.id;
  const [invoiceNumber, setInvoiceNumber] = useState(order?.invoice_number || "");
  const [savedInvoiceNumber, setSavedInvoiceNumber] = useState(order?.invoice_number || "");
  const [paymentStatus, setPaymentStatus] = useState("");
  const [error, setError] = useState("");
  const [receiptFile, setReceiptFile] = useState(null);
  const [receiptPreviewAvailable, setReceiptPreviewAvailable] = useState(true);
  const [receiptError, setReceiptError] = useState("");
  const [receiptErrorKey, setReceiptErrorKey] = useState(0);
  const [existingReceiptUrl, setExistingReceiptUrl] = useState("");
  const [existingReceiptState, setExistingReceiptState] = useState("idle");
  const [existingReceiptPreviewFailed, setExistingReceiptPreviewFailed] = useState(false);
  const receiptInputRef = useRef(null);
  const [versionConflict, setVersionConflict] = useState(false);
  const [focusDrawerAfterClose, setFocusDrawerAfterClose] = useState(false);
  const orderSnapshotRef = useRef(order);
  const acceptedVersion = useRef(order?.updated_at || null);

  useEffect(() => {
    orderSnapshotRef.current = order;
  }, [order]);

  useEffect(() => {
    if (open || !focusDrawerAfterClose) return;
    document.querySelector(".pq-order-detail-drawer")?.focus({ preventScroll: true });
    setFocusDrawerAfterClose(false);
  }, [focusDrawerAfterClose, nested, open]);

  useEffect(() => {
    if (!open || !orderId) return;
    const openedOrder = orderSnapshotRef.current;
    acceptedVersion.current = openedOrder?.updated_at || null;
    setInvoiceNumber(openedOrder?.invoice_number || "");
    setSavedInvoiceNumber(openedOrder?.invoice_number || "");
    setPaymentStatus("");
    setError("");
    setReceiptFile(null);
    setReceiptPreviewAvailable(true);
    setReceiptError("");
    setReceiptErrorKey((current) => current + 1);
    setVersionConflict(false);
    if (receiptInputRef.current) receiptInputRef.current.value = "";
  }, [open, orderId]);

  useEffect(() => {
    let active = true;
    if (!showReceipt) {
      setExistingReceiptUrl("");
      setExistingReceiptState("none");
      setExistingReceiptPreviewFailed(false);
      return () => { active = false; };
    }
    const loadReceipt = async () => {
      if (!order?.invoice_payment) {
        setExistingReceiptUrl("");
        setExistingReceiptState("none");
        setExistingReceiptPreviewFailed(false);
        return;
      }
      setExistingReceiptUrl("");
      setExistingReceiptState("loading");
      setExistingReceiptPreviewFailed(false);
      try {
        const signedUrl = await createSignedOrderAssetUrlFromStoredUrl({
          bucket: "payment-invoice",
          url: order.invoice_payment,
        });
        if (active) {
          setExistingReceiptUrl(signedUrl || "");
          setExistingReceiptState(signedUrl ? "ready" : "error");
        }
      } catch {
        if (active) {
          setExistingReceiptUrl("");
          setExistingReceiptState("error");
        }
      }
    };
    loadReceipt();
    return () => { active = false; };
  }, [order?.invoice_payment, orderId, showReceipt]);

  const receiptPreviewUrl = useMemo(() => {
    if (!receiptFile || typeof URL.createObjectURL !== "function") return "";
    return URL.createObjectURL(receiptFile);
  }, [receiptFile]);

  useEffect(() => () => {
    if (receiptPreviewUrl && typeof URL.revokeObjectURL === "function") URL.revokeObjectURL(receiptPreviewUrl);
  }, [receiptPreviewUrl]);

  useEffect(() => {
    if (!open || !orderId) return;
    if (remoteOrderMissing || (acceptedVersion.current && order?.updated_at && acceptedVersion.current !== order.updated_at)) {
      setVersionConflict(true);
    }
  }, [open, orderId, order?.updated_at, remoteOrderMissing]);

  if (!open || !order) return null;

  const options = correctionMode
    ? [
      { value: "", label: "Selecciona el estado" },
      { value: PAYMENT_STATUS.PENDING, label: "Pendiente" },
      { value: PAYMENT_STATUS.PARTIAL, label: "Pago parcial" },
    ]
    : productionPartialResolutionMode
      ? [
        { value: "", label: "Selecciona el estado" },
        { value: PAYMENT_STATUS.PAID, label: "Pagado" },
        { value: PAYMENT_STATUS.CREDIT, label: "Pago a crédito" },
      ]
      : [
        { value: "", label: "Selecciona el estado" },
        { value: PAYMENT_STATUS.PARTIAL, label: "Pago parcial" },
        { value: PAYMENT_STATUS.CREDIT, label: "Pago a crédito" },
        { value: PAYMENT_STATUS.PAID, label: "Pagado" },
      ];
  const invoiceEditable = canAssignInvoiceCode && canManagePayment && order.payment_status === PAYMENT_STATUS.PENDING
    && !correctionMode && !productionPartialResolutionMode;
  const invoiceValue = invoiceNumber.trim();
  const storedInvoiceValue = String(savedInvoiceNumber || "").trim();
  const canPayWithNewCashierInvoice = !showReceipt
    && invoiceEditable
    && order.invoice_assignment_mode === "cashier"
    && paymentStatus === PAYMENT_STATUS.PAID
    && Boolean(invoiceValue);
  const canSaveInvoice = invoiceEditable && paymentStatus !== PAYMENT_STATUS.PAID
    && Boolean(invoiceValue) && invoiceValue !== storedInvoiceValue && !loading && !versionConflict;
  const statusIsValid = options.some((option) => option.value === paymentStatus && option.value !== "");
  const hasRequiredInvoice = Boolean(invoiceValue || order.invoice_number?.trim());
  const creditIsEligible = paymentStatus !== PAYMENT_STATUS.CREDIT || Boolean(order.client_id && hasRequiredInvoice);
  const invoiceRequiredForPayment = !correctionMode
    && [PAYMENT_STATUS.PARTIAL, PAYMENT_STATUS.CREDIT, PAYMENT_STATUS.PAID].includes(paymentStatus);
  const invoiceMissing = invoiceRequiredForPayment && !hasRequiredInvoice;
  const invoiceMissingMessage = order.invoice_assignment_mode === "cashier"
    && canAssignInvoiceCode && canManagePayment && order.payment_status === PAYMENT_STATUS.PENDING
    ? "Caja debe registrar y guardar el código de facturación antes de continuar."
    : "Ventas debe registrar el código de facturación antes de continuar.";
  const paidReceiptIsRequired = showReceipt && paymentStatus === PAYMENT_STATUS.PAID && !correctionMode && !productionPartialResolutionMode;
  const hasPaymentEvidence = Boolean(receiptFile || hasVerifiedPaymentReceipt);
  const paidReceiptIsEligible = !paidReceiptIsRequired || hasPaymentEvidence;
  const canSubmit = canManagePayment && !loading && !versionConflict && statusIsValid && creditIsEligible
    && (correctionMode || hasRequiredInvoice) && paidReceiptIsEligible
    && (!invoiceEditable || invoiceValue === storedInvoiceValue || canPayWithNewCashierInvoice);

  const handleReceiptAccepted = async ([file]) => {
    if (!file) return;
    const validation = await validateReceiptFile(file);
    if (!validation.isValid) {
      setReceiptError(validation.error || "La imagen del comprobante no es válida.");
      setReceiptErrorKey((current) => current + 1);
      return;
    }
    setReceiptFile(file);
    setReceiptPreviewAvailable(validation.previewAvailable !== false);
    setReceiptError("");
  };

  const handleRemoveReceipt = () => {
    if (receiptInputRef.current) receiptInputRef.current.value = "";
    setReceiptFile(null);
    setReceiptPreviewAvailable(true);
    setReceiptError("");
    setReceiptErrorKey((current) => current + 1);
  };

  const handleAssignInvoiceCode = async () => {
    if (!canSaveInvoice || !onAssignInvoiceCode) return;
    setError("");
    try {
      const result = await onAssignInvoiceCode(invoiceValue, order);
      if (result?.code === "ORDER_STALE") setVersionConflict(true);
      else if (result?.ok === false) setError(result.message || "No se pudo guardar el código de facturación.");
      else {
        if (result?.order?.updated_at) {
          acceptedVersion.current = result.order.updated_at;
          orderSnapshotRef.current = result.order;
        }
        setInvoiceNumber(invoiceValue);
        setSavedInvoiceNumber(invoiceValue);
      }
    } catch (saveError) {
      if (saveError?.code === "ORDER_STALE") setVersionConflict(true);
      else setError(saveError?.message || "No se pudo guardar el código de facturación.");
    }
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setError("");
    try {
      const result = await onConfirm({
        paymentStatus,
        receiptFile,
        invoiceNumber: invoiceValue || String(order.invoice_number || "").trim(),
        isPaymentCorrection: correctionMode,
        ...(productionPartialResolutionMode ? { isProductionPartialResolution: true } : {}),
      });
      if (result?.code === "ORDER_STALE") setVersionConflict(true);
      else if (result?.ok && nested) setFocusDrawerAfterClose(true);
      else if (result?.ok === false && result?.message) setError(result.message);
    } catch (submitError) {
      if (submitError?.code === "ORDER_STALE") setVersionConflict(true);
      else setError(submitError?.message || "No se pudo guardar el pago.");
    }
  };

  const title = correctionMode ? "Corregir estado de pago" : productionPartialResolutionMode ? "Resolver pago" : "Gestionar pagos";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      hideStripe
      closeOnBackdrop
      closeOnEscape
      className="ps-file-details-modal pfm-modal"
      overlayClassName={`ps-file-details-overlay pfm-file-details-overlay${nested ? " pfm-nested-overlay" : ""}`}
      returnFocusFallback={nested ? ".pq-order-detail-drawer" : null}
      headerContent={<><span className="pfm-order-id">Orden #{String(order.id || "").slice(0, 8).toUpperCase()}</span><h3 className="ps-file-details-title">{title}</h3></>}
      footer={(
        <div className="pq-dialog-actions pfm-actions">
          <button type="button" className="pq-btn pq-btn-secondary" onClick={onClose} disabled={loading}>Cancelar</button>
          {canSaveInvoice && <button type="button" className="pq-btn pq-btn-secondary" onClick={handleAssignInvoiceCode} disabled={loading || !onAssignInvoiceCode}>Guardar código</button>}
          <button type="button" className="pq-btn pq-btn-primary" onClick={handleSubmit} disabled={!canSubmit}>
            {loading ? "Guardando..." : correctionMode ? "Guardar corrección" : "Guardar cambios"}
          </button>
        </div>
      )}
    >
      <div className="pfm-modal-content pfm-simple-fields">
        <label className="pfm-simple-field" htmlFor="pfm-invoice-number">
          <span>Código de facturación</span>
          <input
            id="pfm-invoice-number"
            type="text"
            value={invoiceNumber}
            onChange={(event) => setInvoiceNumber(event.target.value)}
            readOnly={!invoiceEditable || versionConflict}
            disabled={loading || !canManagePayment || versionConflict}
            autoComplete="off"
          />
        </label>
        {invoiceMissing && <p className="pfm-error" role="status">{invoiceMissingMessage}</p>}
        {invoiceEditable && invoiceValue !== storedInvoiceValue && !canPayWithNewCashierInvoice && (
          <p className="pfm-error" role="status">Guarda el código de facturación antes de registrar el pago.</p>
        )}
        <label className="pfm-simple-field" htmlFor="pfm-payment-status">
          <span>Estado del pago</span>
          <select
            id="pfm-payment-status"
            value={paymentStatus}
            onChange={(event) => setPaymentStatus(event.target.value)}
            disabled={loading || !canManagePayment || versionConflict}
          >
            {options.map((option) => <option key={option.value || "empty"} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        {showReceipt && paymentStatus === PAYMENT_STATUS.PAID && !correctionMode && !productionPartialResolutionMode && (
          <div className="pfm-receipt-section">
            <span className="pfm-label">Comprobante de pago</span>
            {receiptFile ? (
              <div className="pfm-receipt-card">
                <input
                  ref={receiptInputRef}
                  className="pfm-receipt-picker-input"
                  type="file"
                  accept={PAYMENT_RECEIPT_ACCEPT}
                  tabIndex={-1}
                  aria-hidden="true"
                  disabled={loading || !canManagePayment || versionConflict}
                  onChange={(event) => {
                    const selectedFile = event.currentTarget.files?.[0];
                    event.currentTarget.value = "";
                    if (selectedFile) void handleReceiptAccepted([selectedFile]);
                  }}
                />
                {receiptPreviewAvailable && receiptPreviewUrl ? (
                  <a href={receiptPreviewUrl} target="_blank" rel="noreferrer">
                    <img src={receiptPreviewUrl} alt="Vista previa del comprobante" className="pfm-receipt-preview" />
                  </a>
                ) : (
                  <div className="pfm-receipt-no-preview">
                    <Icons.Image aria-hidden="true" />
                    <span>{receiptFile.name}</span>
                    <small>Vista previa no disponible</small>
                  </div>
                )}
                <div className="pfm-receipt-actions">
                  <span>{receiptFile.name}</span>
                  <div>
                    <button type="button" className="pfm-receipt-btn" onClick={() => receiptInputRef.current?.click()} disabled={loading || !canManagePayment || versionConflict}>
                      <Icons.Edit aria-hidden="true" /> Cambiar
                    </button>
                    <button type="button" className="pfm-receipt-btn pfm-receipt-btn--danger" onClick={handleRemoveReceipt} disabled={loading || !canManagePayment || versionConflict}>
                      <Icons.Trash aria-hidden="true" /> Eliminar
                    </button>
                  </div>
                </div>
                {receiptError && <p className="pfm-error" role="alert">{receiptError}</p>}
              </div>
            ) : (
              <FileUploadZone
                accept={PAYMENT_RECEIPT_ACCEPT}
                mode="image"
                replaceMode
                inputRef={receiptInputRef}
                buttonLabel="Seleccionar desde el ordenador"
                hint={PAYMENT_RECEIPT_HINT}
                disabled={loading || !canManagePayment || versionConflict}
                externalError={receiptError}
                externalErrorKey={receiptErrorKey}
                onFilesAccepted={handleReceiptAccepted}
              />
            )}
            {existingReceiptUrl && !receiptFile && (
              <div className="pfm-existing-receipt">
                <span className="pfm-label">Comprobante actual</span>
                <a href={existingReceiptUrl} target="_blank" rel="noreferrer">
                  {existingReceiptPreviewFailed ? (
                    <div className="pfm-receipt-no-preview"><Icons.Image aria-hidden="true" /><span>Vista previa no disponible</span></div>
                  ) : (
                    <img src={existingReceiptUrl} alt="Comprobante de pago actual" className="pfm-receipt-preview" onError={() => setExistingReceiptPreviewFailed(true)} />
                  )}
                </a>
              </div>
            )}
            {order.invoice_payment && existingReceiptState === "loading" && <p className="pfm-existing-receipt-state" role="status">Cargando comprobante actual…</p>}
            {order.invoice_payment && existingReceiptState === "error" && <p className="pfm-existing-receipt-state" role="status">No se pudo cargar la vista previa del comprobante. El archivo almacenado se conserva.</p>}
            {paidReceiptIsRequired && !hasPaymentEvidence && <p className="pfm-error" role="status">Para marcar la orden como pagada debes adjuntar un comprobante verificado.</p>}
          </div>
        )}
        {showReceipt && correctionMode && existingReceiptUrl && (
          <div className="pfm-existing-receipt">
            <span className="pfm-label">Comprobante actual (solo lectura)</span>
            <a href={existingReceiptUrl} target="_blank" rel="noreferrer" aria-label="Abrir comprobante de pago actual">
              {existingReceiptPreviewFailed ? <div className="pfm-receipt-no-preview"><Icons.Image aria-hidden="true" /><span>Vista previa no disponible</span></div> : <img src={existingReceiptUrl} alt="Comprobante de pago actual" className="pfm-receipt-preview" onError={() => setExistingReceiptPreviewFailed(true)} />}
            </a>
          </div>
        )}
        {showReceipt && correctionMode && order.invoice_payment && existingReceiptState === "loading" && <p className="pfm-existing-receipt-state" role="status">Cargando comprobante actual…</p>}
        {showReceipt && correctionMode && order.invoice_payment && existingReceiptState === "error" && <p className="pfm-existing-receipt-state" role="status">No se pudo cargar la vista previa del comprobante. Puedes guardar la corrección; el archivo almacenado se conserva.</p>}
        {versionConflict && <p className="pfm-error" role="alert">La orden cambió en otro lugar. Cierra y vuelve a abrirla.</p>}
        {error && <p className="pfm-error" role="alert">{error}</p>}
        {paymentStatus === PAYMENT_STATUS.CREDIT && !order.client_id && <p className="pfm-error" role="status">Para aprobar crédito, la orden debe tener un cliente registrado.</p>}
      </div>
    </Modal>
  );
}
