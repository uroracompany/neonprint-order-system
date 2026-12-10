import { Modal } from "./CreateOrderModal";

export default function OrderEditModalShell({
  open,
  onClose,
  title,
  children,
  hideStripe = false,
  className = "",
  closeOnEscape = false,
  stickyHeader = false,
  footer = null,
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      hideStripe={hideStripe}
      className={className}
      closeOnEscape={closeOnEscape}
      stickyHeader={stickyHeader}
      footer={footer}
    >
      {children}
    </Modal>
  );
}
