import { Modal } from "./CreateOrderModal";

export default function OrderEditModalShell({
  open,
  onClose,
  title,
  children,
  wide = false,
  hideStripe = false,
  className = "",
  closeOnEscape = false,
  stickyHeader = false,
  footer = null,
  clientLookupVisible = false,
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      wide={wide}
      hideStripe={hideStripe}
      className={className}
      closeOnEscape={closeOnEscape}
      stickyHeader={stickyHeader}
      footer={footer}
      bodyClassName={`client-focus-body${clientLookupVisible ? " is-client-focus-active" : ""}`}
      bodyOverlay={<div className="client-focus-overlay" aria-hidden="true" />}
      footerClassName={clientLookupVisible ? "is-client-focus-active" : ""}
    >
      {children}
    </Modal>
  );
}
