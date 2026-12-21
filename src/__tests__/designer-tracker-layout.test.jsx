import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { fileURLToPath } from "node:url";
import { OrderDetailModal } from "../pages/page-designer.jsx";
import { getOrderStatusConfig, ORDER_STATUS } from "../utils/constants";

const participationState = vi.hoisted(() => ({ timeline: [], loading: false, error: null }));

vi.mock("../hooks/useOrderParticipation", () => ({
  useOrderParticipation: () => participationState,
}));

vi.mock("../utils/fileAccess", () => ({
  resolveOrderAssetUrl: vi.fn(async (url) => url),
  openOrderAssetUrl: vi.fn(),
  requiresOrderAssetGateway: () => false,
}));

vi.mock("../../supabaseClient", () => ({
  supabase: {
    from: vi.fn(() => {
      const result = { data: [], error: null };
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn(() => query),
        not: vi.fn(() => query),
        order: vi.fn(() => query),
        single: vi.fn(async () => ({ data: null, error: null })),
        then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
      };
      return query;
    }),
    rpc: vi.fn(),
  },
}));

const order = {
  id: "57aacf7a-0e05-4dd0-9f97-77911fd03bd9",
  status: ORDER_STATUS.IN_DESIGN,
  seller_id: "seller-1",
  client_name: "Cliente de prueba",
  description: "Orden de prueba",
  order_type: "normal",
  tracking_token: "tracking-token",
};
const testDirectory = dirname(fileURLToPath(import.meta.url));
const designerStyles = readFileSync(resolve(testDirectory, "../css-components/page-designer.css"), "utf8");
const designerPage = readFileSync(resolve(testDirectory, "../pages/page-designer.jsx"), "utf8");
const designerDetailSource = designerPage.slice(
  designerPage.indexOf("export function OrderDetailModal"),
  designerPage.indexOf("export default function PageDesigner"),
);

describe("Designer order tracker layout", () => {
  it.each([
    ["pending", { timeline: [], loading: true, error: null }],
    ["failed", { timeline: [], loading: false, error: "Historial no disponible" }],
  ])("keeps participation history in its tab and reveals the %s state when selected", (_state, state) => {
    Object.assign(participationState, state);

    render(
      <OrderDetailModal
        onClose={() => {}}
        order={order}
        designerFiles={[]}
        designerPreview={null}
        onRefresh={() => Promise.resolve()}
        onSendToQuotation={() => {}}
        quotationSending={false}
      />,
    );

    const progress = screen.getByRole("region", { name: "Progreso de la orden" });
    expect(within(progress).getByLabelText("Etapas de la orden")).toBeInTheDocument();
    expect(within(progress).getByText("Diseño")).toBeInTheDocument();
    const historyTab = screen.getByRole("tab", { name: "Historial" });
    const historyPanel = document.getElementById(historyTab.getAttribute("aria-controls"));
    expect(screen.getByRole("tab", { name: "Información" })).toHaveAttribute("aria-selected", "true");
    expect(historyTab).toHaveAttribute("aria-selected", "false");
    expect(historyPanel).toHaveAttribute("hidden");
    fireEvent.click(historyTab);
    expect(historyTab).toHaveAttribute("aria-selected", "true");
    expect(historyPanel).not.toHaveAttribute("hidden");
    if (state.loading) expect(screen.getByText("Cargando historial...")).toBeInTheDocument();
    if (state.error) expect(screen.getByRole("alert")).toHaveTextContent(state.error);
  });

  it("renders the tracker first and copies tracking from the labeled header action", async () => {
    Object.assign(participationState, { timeline: [], loading: false, error: null });
    render(
      <OrderDetailModal
        onClose={() => {}}
        order={order}
        designerFiles={[]}
        designerPreview={null}
        onRefresh={() => Promise.resolve()}
        onSendToQuotation={() => {}}
        quotationSending={false}
      />,
    );

    const progress = screen.getByRole("region", { name: "Progreso de la orden" });
    const orderStatus = screen.getByRole("group", { name: "Estado actual de la orden" });
    const dialog = screen.getByRole("dialog", { name: new RegExp(`Orden #${order.id.slice(0, 8).toUpperCase()}`) });
    const headerAction = within(dialog.querySelector(".ps-modal-header")).getByRole("button", { name: "Link de seguimiento" });
    const writeText = vi.fn().mockResolvedValue();
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });

    expect(orderStatus).toBeInTheDocument();
    expect(screen.queryByLabelText("Resumen de la orden")).not.toBeInTheDocument();
    expect(within(progress).getByLabelText("Etapas de la orden")).toBeInTheDocument();
    expect(within(progress).getByText("Diseño")).toBeInTheDocument();
    expect(screen.queryByText("Seguimiento de la orden")).not.toBeInTheDocument();
    expect(headerAction.querySelector('[data-icon="link"]')).toBeInTheDocument();
    expect(dialog.querySelector("input[aria-label='Enlace de seguimiento para el cliente']")).toBeNull();
    expect(within(dialog).queryByRole("region", { name: "Enlace para el cliente" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Enlace de seguimiento para el cliente")).not.toBeInTheDocument();
    fireEvent.click(headerAction);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("https://neonprintrd.com/track/tracking-token"));
  });

  it("keeps work fields read-only and preserves asset save without field updates or authorization badges", () => {
    expect(designerDetailSource).not.toContain("orderFields");
    expect(designerDetailSource).not.toContain("setOrderFields");
    expect(designerDetailSource).not.toMatch(/updateData\.(description|material|termination_type|delivery_date)/);
    expect(designerDetailSource).not.toContain("authorizationBadge=");
    expect(designerDetailSource).toContain("<DesignerOrderFiles");
    expect(designerDetailSource).toContain("isReturnedOrder(order) && <ReturnedBadge />");
    expect(designerDetailSource).toContain('getOrderDescriptionText(order, "Sin descripción: agrégala en Editar")');
    expect(designerDetailSource).toContain("designer-order-modal__content-grid--clean");
    expect(designerDetailSource).not.toMatch(/\border\.material\b/);
    expect(designerDetailSource).not.toMatch(/\border\.termination_type\b/);
    expect(designerDetailSource).not.toMatch(/>\s*Material\s*</);
    expect(designerDetailSource).not.toMatch(/>\s*Terminación\s*</);
  });

  it("reveals the empty participation message only after opening the history tab", () => {
    Object.assign(participationState, { timeline: [], loading: false, error: null });
    render(
      <OrderDetailModal
        onClose={() => {}}
        order={order}
        designerFiles={[]}
        onRefresh={() => Promise.resolve()}
        onSendToQuotation={() => {}}
      />,
    );

    const tab = screen.getByRole("tab", { name: "Historial" });
    const panel = document.getElementById(tab.getAttribute("aria-controls"));
    expect(tab).toHaveAttribute("aria-selected", "false");
    expect(panel).toHaveAttribute("hidden");
    fireEvent.click(tab);
    expect(tab).toHaveAttribute("aria-selected", "true");
    expect(panel).not.toHaveAttribute("hidden");
    expect(screen.getByText("Sin registros de participación aún.")).toBeInTheDocument();
  });

  it("keeps the drawer close control and removes the redundant back-to-list action", async () => {
    const onClose = vi.fn();
    render(
      <OrderDetailModal
        onClose={onClose}
        order={order}
        designerFiles={[]}
        designerPreview={null}
        onRefresh={() => Promise.resolve()}
        onSendToQuotation={() => {}}
        quotationSending={false}
      />,
    );

    expect(screen.getByRole("dialog", { name: new RegExp(`^Orden #${order.id.slice(0, 8).toUpperCase()}`) })).toHaveClass("designer-order-detail-drawer");
    expect(screen.queryByRole("button", { name: "Volver a órdenes" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar modal" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("chooses the route synchronously from order fields and places the review after paired cards", () => {
    Object.assign(participationState, { timeline: [], loading: true, error: null });
    const directOrder = {
      ...order,
      seller_id: null,
      designer_id: "designer-1",
      created_by: "designer-1",
      order_design_type: "INTERNAL_DESING",
    };
    const { rerender } = render(
      <OrderDetailModal order={directOrder} designerFiles={[]} pendingReview={{ reviews: [] }} onClose={() => {}} onRefresh={() => Promise.resolve()} onSendToQuotation={() => {}} />,
    );

    const progress = screen.getByRole("region", { name: "Progreso de la orden" });
    expect(within(progress).queryByText("Pendiente")).not.toBeInTheDocument();
    expect(within(progress).getByText("Diseño")).toBeInTheDocument();

    rerender(
      <OrderDetailModal order={{ ...order, seller_id: null, designer_id: null, created_by: null }} designerFiles={[]} pendingReview={{ reviews: [] }} onClose={() => {}} onRefresh={() => Promise.resolve()} onSendToQuotation={() => {}} />,
    );
    expect(within(screen.getByRole("region", { name: "Progreso de la orden" })).getByText("Pendiente")).toBeInTheDocument();

    rerender(
      <OrderDetailModal order={{ ...order, order_design_type: "EXTERNAL_DESING" }} designerFiles={[]} pendingReview={{ reviews: [] }} onClose={() => {}} onRefresh={() => Promise.resolve()} onSendToQuotation={() => {}} />,
    );
    expect(within(screen.getByRole("region", { name: "Progreso de la orden" })).queryByText("Diseño")).not.toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Progreso de la orden" })).getByText("Pendiente")).toBeInTheDocument();

    const infoGrid = document.querySelector(".designer-order-modal__content-grid");
    const review = document.querySelector(".designer-order-modal__body [role='tabpanel'][id$='-panel-information'] .order-review-card");
    const workCard = within(infoGrid).getByRole("heading", { name: "Trabajo" });
    expect(infoGrid).toContainElement(workCard);
    expect(screen.queryByText("Detalles de la orden de trabajo")).not.toBeInTheDocument();
    expect(infoGrid.compareDocumentPosition(review) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(infoGrid).getByRole("heading", { name: "Cliente" })).toBeInTheDocument();
    expect(within(infoGrid).getByText("Descripción")).toBeInTheDocument();
  });

  it("keeps the tracker white and places tracking copy in the responsive modal header", () => {
    const trackerPanel = designerStyles.match(/\.designer-order-modal__flow \.ps-flow\s*\{([^}]*)\}/)?.[1] || "";
    const headerActions = designerStyles.match(/\.designer-order-detail-drawer \.ps-modal-header-actions\s*\{([^}]*)\}/)?.[1] || "";

    expect(trackerPanel).toMatch(/background:\s*var\(--surface,\s*#fff\)/);
    expect(trackerPanel).toMatch(/min-width:\s*640px/);
    expect(headerActions).toMatch(/display:\s*flex/);
    expect(designerStyles).toMatch(/\.designer-order-detail-drawer \.order-tracking-link__compact-button\.is-labeled/);
    expect(designerStyles).not.toContain(".designer-order-modal__tracking");
  });

  it("places participation history in an accessible tab and keeps its section gutters", () => {
    const historySection = designerStyles.match(/\.designer-order-modal__history\s*\{([^}]*)\}/)?.[1] || "";

    expect(designerDetailSource).toContain("<WorkbenchDetailTabs");
    expect(readFileSync(resolve("src/components/workbench/WorkbenchDetailParts.jsx"), "utf8")).toContain('role="tablist"');
    expect(designerDetailSource).toContain('["history", "Historial"]');
    expect(historySection).toContain("margin-left: var(--designer-order-modal-section-gutter, 20px)");
    expect(historySection).toContain("margin-right: var(--designer-order-modal-section-gutter, 20px)");
  });

  it("matches Sales tracker geometry and uses responsive Sales-like information rows", () => {
    expect(designerStyles).toMatch(/\.designer-order-modal__flow \.ps-flow-circle\s*\{[^}]*width:\s*30px;[^}]*height:\s*30px;[^}]*font-size:\s*11px;/s);
    expect(designerStyles).toMatch(/\.designer-order-modal__flow \.ps-flow-label\s*\{[^}]*font-size:\s*10px;[^}]*font-weight:\s*500;[^}]*line-height:\s*1\.2;/s);
    expect(designerStyles).toMatch(/\.designer-order-modal__content-grid\s*\{[^}]*minmax\(0, 1\.12fr\) minmax\(320px, 0\.88fr\)[^}]*gap:\s*16px;/s);
    expect(designerStyles).toMatch(/@media\s*\(max-width:\s*900px\)\s*\{\s*\.designer-order-modal__content-grid\s*\{\s*grid-template-columns:\s*1fr;/);
    expect(designerStyles).toMatch(/\.designer-order-modal__info-row\s*\{[^}]*border-bottom:\s*1px solid/s);
  });

  it("renders the order-type badge, creation date, phone and overdue label in clean detail cards", () => {
    Object.assign(participationState, { timeline: [], loading: false, error: null });
    const cleanOrder = {
      ...order,
      status: ORDER_STATUS.IN_DESIGN,
      created_at: "2020-01-02T15:04:00.000Z",
      client_contact: "18492082938",
      delivery_date: "2020-01-01",
      material: "Vinilo",
      termination_type: "Laminado",
    };

    render(
      <OrderDetailModal
        onClose={() => {}}
        order={cleanOrder}
        designerFiles={[]}
        designerPreview={null}
        onRefresh={() => Promise.resolve()}
        onSendToQuotation={() => {}}
        quotationSending={false}
      />,
    );

    const infoGrid = document.querySelector(".designer-order-modal__content-grid");
    expect(infoGrid).toHaveClass("designer-order-modal__content-grid--clean");
    expect(within(infoGrid).getByRole("heading", { name: "Cliente" })).toBeInTheDocument();
    expect(within(infoGrid).getByRole("heading", { name: "Trabajo" })).toBeInTheDocument();
    expect(within(infoGrid).getAllByText("Cliente").length).toBeGreaterThanOrEqual(2);
    expect(within(infoGrid).queryByText("Material")).not.toBeInTheDocument();
    expect(within(infoGrid).queryByText("Terminación")).not.toBeInTheDocument();
    expect(within(infoGrid).queryByText("Vinilo")).not.toBeInTheDocument();
    expect(within(infoGrid).queryByText("Laminado")).not.toBeInTheDocument();

    expect(within(infoGrid).getByText("Normal")).toHaveClass("acm-badge", "neutral");
    const createdRow = within(infoGrid).getByText("Creada").closest(".designer-order-modal__info-row");
    expect(createdRow).toHaveTextContent("2020");
    const deliveryValue = within(infoGrid).getByText("Atrasada");
    expect(deliveryValue).toHaveClass("designer-order-modal__info-value--overdue");
    expect(deliveryValue.closest(".designer-order-modal__info-row")).toHaveTextContent("Entrega");
    expect(deliveryValue.closest(".designer-order-modal__info-row")).not.toHaveTextContent("01/01/2020");

    const whatsappLink = within(infoGrid).getByRole("link", { name: /18492082938/ });
    expect(whatsappLink).toHaveAttribute("href", "https://wa.me/18492082938");
    expect(whatsappLink).toHaveAttribute("target", "_blank");
    expect(whatsappLink).toHaveClass("designer-order-modal__contact-link");
    expect(infoGrid.querySelector(".pd-whatsapp-btn")).toBeNull();
  });

  it("shows a neutral badge when the delivery date is unspecified", () => {
    Object.assign(participationState, { timeline: [], loading: false, error: null });
    render(
      <OrderDetailModal
        onClose={() => {}}
        order={{ ...order, delivery_date: null }}
        designerFiles={[]}
        designerPreview={null}
        onRefresh={() => Promise.resolve()}
        onSendToQuotation={() => {}}
        quotationSending={false}
      />,
    );

    const infoGrid = document.querySelector(".designer-order-modal__content-grid");
    const deliveryRow = within(infoGrid).getByText("Entrega").closest(".designer-order-modal__info-row");
    expect(within(deliveryRow).getByText("Sin especificar")).toHaveClass("acm-badge", "neutral");
  });

  it("scopes the clean Diseño detail cards without changing the shared modal contract", () => {
    const cleanCard = designerStyles.match(/\.designer-order-modal__content-grid--clean\s*>\s*\.designer-order-modal__card\s*\{([^}]*)\}/)?.[1] || "";
    const cleanTitle = designerStyles.match(/\.designer-order-modal__content-grid--clean\s+\.designer-order-modal__card-title\s+h4\s*\{([^}]*)\}/)?.[1] || "";
    const cleanRow = designerStyles.match(/\.designer-order-modal__content-grid--clean\s+\.designer-order-modal__info-row\s*\{([^}]*)\}/)?.[1] || "";
    const cleanLabel = designerStyles.match(/\.designer-order-modal__content-grid--clean\s+\.designer-order-modal__info-row\s*>\s*div\s*>\s*span:first-child\s*\{([^}]*)\}/)?.[1] || "";
    const cleanValue = designerStyles.match(/\.designer-order-modal__content-grid--clean\s+\.designer-order-modal__info-row\s+strong\s*\{([^}]*)\}/)?.[1] || "";
    const cleanMuted = designerStyles.match(/\.designer-order-modal__content-grid--clean\s+\.designer-order-modal__info-row\s+strong\.designer-order-modal__info-value--muted\s*\{([^}]*)\}/)?.[1] || "";
    const cleanOverdue = designerStyles.match(/\.designer-order-modal__content-grid--clean\s+\.designer-order-modal__info-row\s+strong\.designer-order-modal__info-value--overdue\s*\{([^}]*)\}/)?.[1] || "";
    const cleanLink = designerStyles.match(/\.designer-order-modal__content-grid--clean\s+\.designer-order-modal__contact-link\s*\{([^}]*)\}/)?.[1] || "";

    expect(cleanCard).toMatch(/padding:\s*22px 24px;/);
    expect(cleanCard).toMatch(/background:\s*#FFFFFF;/);
    expect(cleanCard).toMatch(/border:\s*1px solid #E6EBF1;/);
    expect(cleanCard).toMatch(/border-radius:\s*16px;/);
    expect(cleanTitle).toMatch(/font-size:\s*15px;/);
    expect(cleanTitle).toMatch(/font-weight:\s*700;/);
    expect(cleanTitle).toMatch(/color:\s*#1D4ED8;/);
    expect(cleanRow).toMatch(/display:\s*block;/);
    expect(cleanRow).toMatch(/border-bottom:\s*1px solid #E6EBF1;/);
    expect(cleanLabel).toMatch(/color:\s*#64748B;/);
    expect(cleanValue).toMatch(/font-size:\s*15px;/);
    expect(cleanValue).toMatch(/color:\s*#0F172A;/);
    expect(cleanMuted).toMatch(/color:\s*#64748B;/);
    expect(cleanOverdue).toMatch(/color:\s*#DC2626;/);
    expect(cleanLink).toMatch(/color:\s*#0F172A;/);
    expect(cleanLink).toMatch(/text-decoration:\s*none;/);
    expect(designerStyles).toMatch(/\.designer-order-modal__content-grid\s*\{[^}]*minmax\(0, 1\.12fr\) minmax\(320px, 0\.88fr\)[^}]*gap:\s*16px;/s);
    expect(designerStyles).toMatch(/\.designer-order-modal__info-row\s*\{[^}]*display:\s*grid;[^}]*border-bottom:\s*1px solid/s);
  });

  it("labels the matching creation event as Designer only for designer-created orders", () => {
    Object.assign(participationState, {
      timeline: [
        { role: "seller", role_label: "Vendedor", user_name: "Luis Martínez", user_id: "designer-1", action: "Creó la orden", timestamp: "2026-10-18T23:30:00Z" },
        { role: "seller", role_label: "Vendedor", user_name: "Luis Martínez", user_id: "designer-1", action: "Actualizó la orden", timestamp: "2026-10-18T23:31:00Z" },
        { role: "seller", role_label: "Vendedor", user_name: "Usuario desconocido", action: "Creó la orden", timestamp: "2026-10-18T23:32:00Z" },
        { role: "seller", role_label: "Vendedor", user_name: "Vendedor distinto", user_id: "seller-1", action: "Creó la orden", timestamp: "2026-10-18T23:33:00Z" },
      ],
      loading: false,
      error: null,
    });
    const designerCreatedOrder = {
      ...order,
      seller_id: null,
      designer_id: "designer-1",
      created_by: "designer-1",
    };

    render(<OrderDetailModal order={designerCreatedOrder} designerFiles={[]} onClose={() => {}} onRefresh={() => Promise.resolve()} onSendToQuotation={() => {}} />);

      fireEvent.click(screen.getByRole("tab", { name: "Historial" }));

    const entries = document.querySelectorAll(".participation-entry");
    expect(within(entries[0]).getByText("Diseñador")).toBeInTheDocument();
    expect(within(entries[0]).getByText("Luis Martínez")).toBeInTheDocument();
    expect(entries[0].querySelector(".participation-icon").style.color).toBe("rgb(139, 92, 246)");
    expect(within(entries[1]).getByText("Vendedor")).toBeInTheDocument();
    expect(within(entries[1]).getByText("Actualizó la orden")).toBeInTheDocument();
    expect(within(entries[2]).getByText("Vendedor")).toBeInTheDocument();
    expect(within(entries[2]).getByText("Usuario desconocido")).toBeInTheDocument();
    expect(within(entries[3]).getByText("Vendedor")).toBeInTheDocument();
    expect(within(entries[3]).getByText("Vendedor distinto")).toBeInTheDocument();
  });

  it("preserves the Seller attribution for a seller-created order", () => {
    Object.assign(participationState, {
      timeline: [{ role: "seller", role_label: "Vendedor", user_name: "Luis Martínez", user_id: "seller-1", action: "Creó la orden", timestamp: "2026-10-18T23:30:00Z" }],
      loading: false,
      error: null,
    });

    render(<OrderDetailModal order={order} designerFiles={[]} onClose={() => {}} onRefresh={() => Promise.resolve()} onSendToQuotation={() => {}} />);

    fireEvent.click(screen.getByRole("tab", { name: "Historial" }));

    const creationEntry = document.querySelector(".participation-entry");
    expect(within(creationEntry).getByText("Vendedor")).toBeInTheDocument();
    expect(creationEntry.querySelector(".participation-icon").style.color).toBe("var(--pink)");
  });

  it.each([ORDER_STATUS.IN_DESIGN, ORDER_STATUS.CANCELLED])("shows the configured colored dot for status %s", (status) => {
    Object.assign(participationState, { timeline: [], loading: false, error: null });
    const expectedConfig = getOrderStatusConfig(status);
    const expectedDot = document.createElement("span");
    expectedDot.style.background = expectedConfig.dot;

    render(<OrderDetailModal order={{ ...order, status }} designerFiles={[]} onClose={() => {}} onRefresh={() => Promise.resolve()} onSendToQuotation={() => {}} />);

    const statusGroup = screen.getByRole("group", { name: "Estado actual de la orden" });
    const statusBadge = statusGroup.querySelector(".acm-badge");
    const dot = statusBadge.querySelector(".acm-badge-dot");
    expect(statusBadge).toHaveTextContent(expectedConfig.label);
    expect(dot).toHaveStyle({ width: "5px", height: "5px", borderRadius: "50%", flex: "0 0 auto" });
    expect(dot.style.background).toBe(expectedDot.style.background);
    expect(statusGroup).toHaveTextContent(expectedConfig.label);
    expect(designerStyles).toMatch(/\.designer-order-detail-drawer \.ps-modal-title\s*\{[^}]*display:\s*flex;/s);
  });
});
