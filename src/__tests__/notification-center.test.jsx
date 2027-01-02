import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import NotificationCenter from "../components/NotificationCenter";

const notificationCenterStyles = readFileSync("src/components/NotificationCenter.css", "utf8");

const baseProps = {
  notifications: [],
  unreadCount: 0,
  onMarkAsRead: vi.fn(),
  onMarkAllAsRead: vi.fn(),
  onArchive: vi.fn(),
  onDelete: vi.fn(),
};

const toasts = [
  { id: "success", type: "order_completed", title: "Exito", message: "Orden enviada a Control de caja." },
  { id: "error", type: "order_cancelled", title: "Error", message: "No se pudo asignar." },
  { id: "warning", type: "order_updated", title: "Advertencia", message: "Revisa la orden." },
  { id: "info", type: "info", title: "Info", message: "Notificacion informativa." },
];

const notifications = [
  {
    id: "notification-1",
    type: "info",
    title: "Info",
    message: "Notificacion persistente.",
    created_at: new Date("2026-06-17T12:00:00Z").toISOString(),
    is_archived: false,
    deleted_at: null,
    is_read: false,
  },
];

const variantToasts = [
  { id: "variant-success", type: "info", title: "Success variant", message: "Cliente registrado.", metadata: { variant: "success" } },
  { id: "variant-error", type: "info", title: "Error variant", message: "Error controlado.", metadata: { variant: "error" } },
  { id: "variant-warning", type: "info", title: "Warning variant", message: "Advertencia controlada.", metadata: { variant: "warning" } },
  { id: "variant-info", type: "info", title: "Info variant", message: "Info controlada.", metadata: { variant: "info" } },
];

const orderSuccessToasts = [
  { id: "created", type: "new_order", title: "Orden creada", message: "La orden fue creada correctamente.", metadata: { event_kind: "order_created", variant: "success" } },
  { id: "routed", type: "order_assigned", title: "Enviada a Diseño", message: "La orden fue enviada a Diseño exitosamente a Ana.", metadata: { event_kind: "designer_assigned_confirmation", variant: "success" } },
  { id: "paid", type: "order_updated", title: "Pago confirmado", message: "La orden fue marcada como pagada.", metadata: { event_kind: "payment_confirmed", variant: "payment_confirmed" } },
];

const legacyPaymentToasts = [
  { id: "legacy-paid", type: "order_updated", title: "Pago actualizado", message: "La orden de JP MORGAN fue marcada como pagada.", metadata: { event_kind: "payment_updated", payment_status: "pagado" } },
  { id: "legacy-partial", type: "order_updated", title: "Pago actualizado", message: "La orden tiene pago parcial.", metadata: { event_kind: "payment_updated", payment_status: "parcial" } },
  { id: "legacy-credit", type: "order_updated", title: "Pago actualizado", message: "La orden está a crédito.", metadata: { event_kind: "payment_updated", payment_status: "credito" } },
];

describe("NotificationCenter", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("closes with Escape, as the windows do", () => {
    render(<NotificationCenter {...baseProps} notifications={notifications} />);
    fireEvent.click(screen.getByRole("button", { name: /^Notificaciones/ }));
    expect(screen.getByText("Notificacion persistente.")).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByText("Notificacion persistente.")).not.toBeInTheDocument();
  });

  it("renders floating toasts in document.body so modal stacking contexts cannot cover them", () => {
    const onDismissToast = vi.fn();
    const { container } = render(
      <div data-testid="header-stacking-context" style={{ position: "sticky", zIndex: 15, backdropFilter: "blur(18px)" }}>
        <NotificationCenter {...baseProps} toasts={toasts} onDismissToast={onDismissToast} />
      </div>
    );

    const stack = document.body.querySelector(".nc-toast-stack");
    expect(stack).toBeInTheDocument();
    expect(stack.parentElement).toBe(document.body);
    expect(container.querySelector(".nc-toast-stack")).toBeNull();
    expect(getComputedStyle(stack).fontFamily).toContain("Poppins");

    const successToast = screen.getByText("Exito").closest(".nc-toast");
    expect(successToast).toHaveClass("completed");
    expect(successToast.querySelector(".nc-toast-icon polyline")).toBeInTheDocument();
    expect(successToast.querySelector(".nc-toast-icon path")).not.toBeInTheDocument();
    expect(getComputedStyle(successToast).fontFamily).toContain("Poppins");
    expect(screen.getByText("Error").closest(".nc-toast")).toHaveClass("cancelled");
    expect(screen.getByText("Advertencia").closest(".nc-toast")).toHaveClass("updated");
    expect(screen.getByText("Info").closest(".nc-toast")).toHaveClass("info");

    fireEvent.click(screen.getAllByRole("button", { name: "Cerrar" })[0]);
    expect(onDismissToast).toHaveBeenCalledWith("success");
  });

  it("uses Poppins for the notification bell panel and persistent notification items", () => {
    render(
      <NotificationCenter
        {...baseProps}
        notifications={notifications}
        unreadCount={1}
        toasts={[]}
        onDismissToast={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Notificaciones, 1 sin leer" }));

    expect(getComputedStyle(document.querySelector(".nc-bell-wrap")).fontFamily).toContain("Poppins");
    expect(getComputedStyle(document.querySelector(".nc-panel")).fontFamily).toContain("Poppins");
    expect(getComputedStyle(document.querySelector(".nc-item")).fontFamily).toContain("Poppins");
    expect(getComputedStyle(document.querySelector(".nc-link-btn")).fontFamily).toContain("Poppins");
  });

  it("keeps designer notification modal styling independent from section theme variables", () => {
    render(
      <div
        style={{
          "--surface": "#111827",
          "--border": "#7c3aed",
          "--text": "#fef2f2",
          "--text-sub": "#fde68a",
          "--text-muted": "#f97316",
          "--primary": "#dc2626",
        }}
      >
        <NotificationCenter
          {...baseProps}
          notifications={notifications}
          unreadCount={1}
          toasts={[]}
          onDismissToast={vi.fn()}
        />
      </div>
    );

    fireEvent.click(screen.getByRole("button", { name: "Notificaciones, 1 sin leer" }));

    expect(getComputedStyle(document.querySelector(".nc-bell-btn")).width).toBe("40px");
    expect(getComputedStyle(document.querySelector(".nc-bell-btn")).borderTopColor).not.toBe("rgb(124, 58, 237)");
    expect(getComputedStyle(document.querySelector(".nc-panel")).backgroundColor).toBe("rgb(255, 255, 255)");
    expect(getComputedStyle(document.querySelector(".nc-panel")).borderTopColor).toBe("rgb(221, 227, 239)");
    expect(getComputedStyle(document.querySelector(".nc-panel-head strong")).color).toBe("rgb(15, 30, 64)");
    expect(getComputedStyle(document.querySelector(".nc-item-msg")).color).toBe("rgb(74, 94, 128)");
  });

  it("renders unread count as a badge and keeps mark-all as an icon button", () => {
    const onMarkAllAsRead = vi.fn();
    render(
      <NotificationCenter
        {...baseProps}
        notifications={notifications}
        unreadCount={1}
        toasts={[]}
        onDismissToast={vi.fn()}
        onMarkAllAsRead={onMarkAllAsRead}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Notificaciones, 1 sin leer" }));

    const unreadBadge = screen.getByText("1 sin leer");
    const markAllButton = screen.getByRole("button", { name: "Marcar todas como leídas" });

    expect(unreadBadge).toHaveClass("nc-unread-badge");
    expect(unreadBadge.querySelector("svg")).toBeInTheDocument();
    expect(getComputedStyle(unreadBadge).fontWeight).toBe("600");
    expect(getComputedStyle(unreadBadge).backgroundColor).toBe("rgb(239, 246, 255)");
    expect(getComputedStyle(unreadBadge).borderTopColor).toBe("rgb(191, 219, 254)");
    expect(getComputedStyle(unreadBadge).color).toBe("rgb(30, 64, 175)");
    expect(markAllButton.querySelector("svg")).toBeInTheDocument();

    fireEvent.click(markAllButton);

    expect(onMarkAllAsRead).toHaveBeenCalledTimes(1);
  });

  it("assigns visual action classes to notification action buttons", () => {
    render(
      <NotificationCenter
        {...baseProps}
        notifications={notifications}
        unreadCount={1}
        toasts={[]}
        onDismissToast={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Notificaciones, 1 sin leer" }));

    expect(getComputedStyle(document.querySelector(".nc-item-actions")).opacity).toBe("1");
    const markReadButton = screen.getByTitle("Marcar como leída");
    const archiveButton = screen.getByTitle("Archivar");
    const deleteButton = screen.getByTitle("Eliminar");

    expect(markReadButton).toHaveClass("mark-read");
    expect(archiveButton).toHaveClass("archive");
    expect(deleteButton).toHaveClass("delete");

    [markReadButton, archiveButton, deleteButton].forEach((button) => {
      const style = getComputedStyle(button);
      expect(style.borderTopWidth).toBe("1px");
      expect(style.borderTopStyle).toBe("solid");
      expect(style.width).toBe("30px");
      expect(style.height).toBe("30px");
    });
    expect(notificationCenterStyles).toMatch(/\.nc-action-btn\.mark-read\s*\{[^}]*--nc-action-border:\s*#86efac;/s);
    expect(notificationCenterStyles).toMatch(/\.nc-action-btn\.archive\s*\{[^}]*--nc-action-border:\s*#fcd34d;/s);
    expect(notificationCenterStyles).toMatch(/\.nc-action-btn\.delete\s*\{[^}]*--nc-action-border:\s*#fca5a5;/s);
  });

  it("keeps the notification visible and explains when an action was not persisted", async () => {
    const onArchive = vi.fn().mockResolvedValue({
      ok: false,
      message: "No se pudo archivar la notificación. La bandeja se actualizó.",
    });
    render(
      <NotificationCenter
        {...baseProps}
        notifications={notifications}
        unreadCount={1}
        toasts={[]}
        onDismissToast={vi.fn()}
        onArchive={onArchive}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Notificaciones, 1 sin leer" }));
    fireEvent.click(screen.getByTitle("Archivar"));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("No se pudo archivar la notificación");
    });
    expect(screen.getByText("Notificacion persistente.")).toBeInTheDocument();
    expect(onArchive).toHaveBeenCalledWith("notification-1");
  });

  it("keeps the full notifications shortcut hidden unless a destination is provided", () => {
    render(
      <NotificationCenter
        {...baseProps}
        notifications={notifications}
        unreadCount={1}
        toasts={[]}
        onDismissToast={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Notificaciones, 1 sin leer" }));

    expect(screen.queryByRole("button", { name: "Ver todas las notificaciones" })).not.toBeInTheDocument();
  });

  it("renders a full notifications shortcut that calls onViewAll and closes the mini tray", () => {
    const onViewAll = vi.fn();
    render(
      <NotificationCenter
        {...baseProps}
        notifications={[]}
        unreadCount={0}
        toasts={[]}
        onDismissToast={vi.fn()}
        onViewAll={onViewAll}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Notificaciones" }));
    const viewAllButton = screen.getByRole("button", { name: "Ver todas las notificaciones" });

    expect(viewAllButton).toHaveTextContent("Ver todas");
    const viewAllStyle = getComputedStyle(viewAllButton);
    expect(viewAllStyle.borderTopWidth).toBe("1px");
    expect(viewAllStyle.borderTopStyle).toBe("solid");
    expect(viewAllStyle.borderTopColor).toBe("rgb(71, 85, 105)");
    expect(viewAllStyle.minHeight).toBe("32px");
    expect(viewAllStyle.paddingLeft).toBe("14px");
    expect(viewAllStyle.paddingRight).toBe("14px");
    expect(getComputedStyle(viewAllButton).transitionProperty).not.toContain("transform");

    fireEvent.click(viewAllButton);

    expect(onViewAll).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("No hay notificaciones")).not.toBeInTheDocument();
  });

  it("maps generic metadata variants to the expected toast visual classes", () => {
    render(
      <NotificationCenter
        {...baseProps}
        toasts={variantToasts}
        onDismissToast={vi.fn()}
      />
    );

    expect(screen.getByText("Success variant").closest(".nc-toast")).toHaveClass("completed");
    expect(screen.getByText("Error variant").closest(".nc-toast")).toHaveClass("cancelled");
    expect(screen.getByText("Warning variant").closest(".nc-toast")).toHaveClass("returned");
    expect(screen.getByText("Info variant").closest(".nc-toast")).toHaveClass("info");
    expect(screen.getByText("Success variant").closest(".nc-toast").querySelector(".nc-toast-icon polyline")).toBeInTheDocument();
  });

  it("uses order, check, and money icons for the canonical success event kinds", () => {
    render(
      <NotificationCenter
        {...baseProps}
        toasts={orderSuccessToasts}
        onDismissToast={vi.fn()}
      />
    );

    const created = screen.getByText("Orden creada").closest(".nc-toast");
    const routed = screen.getByText("Enviada a Diseño").closest(".nc-toast");
    const paid = screen.getByText("Pago confirmado").closest(".nc-toast");

    expect(created).toHaveClass("completed");
    expect(created.querySelector(".nc-toast-icon rect")).toBeInTheDocument();
    expect(routed).toHaveClass("completed");
    expect(routed.querySelector(".nc-toast-icon polyline")).toBeInTheDocument();
    expect(paid).toHaveClass("payment");
    expect(paid.querySelector(".nc-toast-icon circle")).toBeInTheDocument();
  });

  it("normalizes legacy paid-payment toast presentation without treating partial or credit as paid", () => {
    render(
      <NotificationCenter
        {...baseProps}
        toasts={legacyPaymentToasts}
        onDismissToast={vi.fn()}
      />
    );

    const paid = screen.getByText("Pago confirmado").closest(".nc-toast");
    expect(paid).toHaveClass("payment");
    expect(paid.querySelector(".nc-toast-icon circle")).toBeInTheDocument();
    expect(screen.getByText("La orden de JP MORGAN fue marcada como pagada.")).toBeInTheDocument();
    const nonPaidToasts = screen.getAllByText("Pago actualizado").map((title) => title.closest(".nc-toast"));
    expect(nonPaidToasts).toHaveLength(2);
    for (const toast of nonPaidToasts) {
      expect(toast).toHaveClass("updated");
      expect(toast.querySelector(".nc-toast-icon circle")).not.toBeInTheDocument();
    }
  });

  it("shows the normalized paid title in the persistent notification panel too", () => {
    render(
      <NotificationCenter
        {...baseProps}
        notifications={[legacyPaymentToasts[0]]}
        onDismissToast={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Notificaciones" }));

    expect(screen.getByText("Pago confirmado")).toBeInTheDocument();
    expect(screen.getByText("La orden de JP MORGAN fue marcada como pagada.")).toBeInTheDocument();
  });

  it("shows in green that an order went to Producción, and not the one that waits for something", () => {
    const authorized = {
      id: "production-authorized",
      type: "order_assigned",
      title: "Pago confirmado: ya está en Producción",
      message: "Orden de Café Aurora.",
      metadata: { event_kind: "production_authorized" },
      created_at: new Date("2026-09-27T12:00:00Z").toISOString(),
      is_archived: false,
      deleted_at: null,
      is_read: false,
    };
    const waiting = { ...authorized, id: "waiting", title: "Pago confirmado: falta algo", message: "Falta el voucher.", metadata: { event_kind: "production_authorized", missing: ["voucher"] } };
    const ordinaryAssignment = {
      id: "ordinary-assignment",
      type: "order_assigned",
      title: "Orden asignada",
      message: "La orden fue asignada a Control de caja.",
      metadata: {},
    };

    render(
      <NotificationCenter
        {...baseProps}
        notifications={[authorized]}
        unreadCount={1}
        toasts={[authorized, waiting, ordinaryAssignment]}
        onDismissToast={vi.fn()}
      />
    );

    const authorizationMessage = screen.getByText(authorized.message);
    const authorizationToast = authorizationMessage.closest(".nc-toast");
    expect(authorizationToast).toHaveClass("completed");
    expect(authorizationToast.querySelector(".nc-toast-icon polyline")).toBeInTheDocument();
    expect(authorizationToast).toHaveTextContent(authorized.title);
    expect(screen.getByText(waiting.message).closest(".nc-toast")).toHaveClass("returned");

    const ordinaryToast = screen.getByText(ordinaryAssignment.message).closest(".nc-toast");
    expect(ordinaryToast).toHaveClass("assigned");
    expect(ordinaryToast.querySelector(".nc-toast-icon polyline")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Notificaciones, 1 sin leer" }));
    expect(document.querySelector(".nc-panel")).toHaveTextContent(authorized.title);
    expect(document.querySelector(".nc-panel")).toHaveTextContent(authorized.message);
  });

  it("renders the Control de caja to Producción confirmation once in green", () => {
    const rawProductionRoute = {
      id: "raw-production-route",
      type: "order_assigned",
      title: "Orden enviada a Producción",
      message: "La orden #09160E68 fue enviada a Producción.",
      metadata: { event_kind: "production_routed" },
    };
    const normalizedProductionRoute = {
      id: "normalized-production-route",
      type: "order_assigned",
      title: "Orden enviada a Producción",
      message: "Orden enviada a producción exitosamente",
      metadata: { event_kind: "production_routed_confirmation", variant: "success" },
    };
    const productionAssignment = {
      id: "production-assignment",
      type: "order_assigned",
      title: "Asignación de Producción",
      message: "La orden fue asignada a tu área.",
      metadata: { event_kind: "production_assigned", variant: "production_assignment" },
    };
    const ordinaryAssignment = {
      id: "ordinary-assignment",
      type: "order_assigned",
      title: "Orden asignada",
      message: "La orden fue asignada a Control de caja.",
      metadata: {},
    };

    render(
      <NotificationCenter
        {...baseProps}
        toasts={[rawProductionRoute, normalizedProductionRoute, productionAssignment, ordinaryAssignment]}
        onDismissToast={vi.fn()}
      />
    );

    const rawConfirmation = screen.getByText(rawProductionRoute.message).closest(".nc-toast");
    const normalizedConfirmation = screen.getByText(normalizedProductionRoute.message).closest(".nc-toast");
    const assignment = screen.getByText(productionAssignment.message).closest(".nc-toast");
    const ordinary = screen.getByText(ordinaryAssignment.message).closest(".nc-toast");

    for (const confirmation of [rawConfirmation, normalizedConfirmation]) {
      expect(confirmation).toHaveClass("completed");
      expect(confirmation.querySelector(".nc-toast-icon polyline")).toBeInTheDocument();
    }
    expect(rawConfirmation).toHaveTextContent("Orden enviada a Producción");
    expect(assignment).toHaveClass("production-assignment");
    expect(assignment.querySelector(".nc-toast-icon polyline")).toBeInTheDocument();
    expect(ordinary).toHaveClass("assigned");
    expect(ordinary.querySelector(".nc-toast-icon polyline")).not.toBeInTheDocument();
  });
  describe("opening the order from a notification (F5-02)", () => {
    const orderId = "a4236f4b-6e8c-4b8f-be32-672ab0ec185a";
    const orderNotification = {
      ...notifications[0],
      id: "order-notification",
      title: "Nueva orden",
      message: "Orden de Cliente Demo lista para Control de caja.",
      order_id: orderId,
    };
    const openBell = () => fireEvent.click(screen.getByRole("button", { name: "Notificaciones, 1 sin leer" }));

    it("opens the order, marks the notification read and closes the panel", async () => {
      const onMarkAsRead = vi.fn().mockResolvedValue({ ok: true });
      const onOpenOrder = vi.fn();
      const order = { id: orderId, client_name: "Cliente Demo" };
      render(
        <NotificationCenter
          {...baseProps}
          notifications={[orderNotification]}
          unreadCount={1}
          onMarkAsRead={onMarkAsRead}
          orders={[{ id: "other" }, order]}
          onOpenOrder={onOpenOrder}
        />,
      );
      openBell();

      fireEvent.click(screen.getByRole("button", { name: /Nueva orden\s*#A4236F4B.*Ver orden$/ }));

      expect(onOpenOrder).toHaveBeenCalledWith(order);
      await waitFor(() => expect(onMarkAsRead).toHaveBeenCalledWith("order-notification"));
      expect(screen.queryByText("Orden de Cliente Demo lista para Control de caja.")).not.toBeInTheDocument();
    });

    it("gives the id to a page that reads the order itself, also when it is not in its list", () => {
      const onOpenOrderId = vi.fn();
      render(<NotificationCenter {...baseProps} notifications={[orderNotification]} unreadCount={1} onOpenOrderId={onOpenOrderId} />);
      openBell();
      fireEvent.click(screen.getByRole("button", { name: /#A4236F4B.*Ver orden$/ }));
      expect(onOpenOrderId).toHaveBeenCalledWith(orderId);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("says the day the way people do", () => {
      render(<NotificationCenter {...baseProps} notifications={[{ ...orderNotification, created_at: new Date().toISOString() }]} unreadCount={1} />);
      openBell();
      expect(screen.getByText(/^hoy, \d{1,2}:\d{2} [ap]\.\s?m\.$/)).toBeInTheDocument();
    });

    it("explains instead of doing nothing when the order is no longer in the user's list", () => {
      const onOpenOrder = vi.fn();
      render(
        <NotificationCenter
          {...baseProps}
          notifications={[orderNotification]}
          unreadCount={1}
          orders={[]}
          onOpenOrder={onOpenOrder}
        />,
      );
      openBell();

      fireEvent.click(screen.getByRole("button", { name: /#A4236F4B.*Ver orden$/ }));

      expect(onOpenOrder).not.toHaveBeenCalled();
      expect(screen.getByRole("alert")).toHaveTextContent("Esta orden ya no está en tu lista");
      expect(screen.getByText("Orden de Cliente Demo lista para Control de caja.")).toBeInTheDocument();
    });

    it("opens the client's credit from a credit notice, only where the page provides it", async () => {
      const onMarkAsRead = vi.fn().mockResolvedValue({ ok: true });
      const onOpenCredit = vi.fn();
      const creditNotification = { ...orderNotification, id: "credit-notification", metadata: { event_kind: "credit_granted", client_id: "client-1" } };
      render(
        <NotificationCenter {...baseProps} notifications={[creditNotification]} unreadCount={1} onMarkAsRead={onMarkAsRead} onOpenCredit={onOpenCredit} />,
      );
      openBell();

      fireEvent.click(screen.getByRole("button", { name: /Nueva orden.*Ver crédito$/ }));

      expect(onOpenCredit).toHaveBeenCalledWith(creditNotification);
      await waitFor(() => expect(onMarkAsRead).toHaveBeenCalledWith("credit-notification"));
    });

    it("keeps notifications without an order, or without an opener, as plain text", () => {
      render(
        <NotificationCenter {...baseProps} notifications={[orderNotification]} unreadCount={1} orders={[]} />,
      );
      openBell();

      expect(screen.queryByRole("button", { name: /Ver orden/ })).not.toBeInTheDocument();
      expect(screen.getByText("Orden de Cliente Demo lista para Control de caja.")).toBeInTheDocument();
    });
  });

  it("gives the bell of every section to its orders and to browser push", () => {
    expect(readFileSync("src/components/workbench/orderboard/BoardBell.jsx", "utf8")).toMatch(/onEnablePush=\{notif\.enablePush\}/);
    for (const page of ["page-delivery", "page-semi-admin", "page-quote"]) {
      const source = readFileSync(`src/pages/${page}.jsx`, "utf8");
      expect(source.slice(source.indexOf("<BoardBell"))).toMatch(/onOpenOrder(Id)?=\{/);
    }
  });
});
