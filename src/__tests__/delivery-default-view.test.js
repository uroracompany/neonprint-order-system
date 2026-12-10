import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const pageSource = readFileSync("src/pages/page-delivery.jsx", "utf8");

describe("Delivery unified workbench", () => {
  it("opens the unified orders workbench with its delivery metrics and filters", () => {
    expect(pageSource).toContain('className="pd-root dlv-root"');
    expect(pageSource).toContain('className="pd-summary-grid dlv-summary-grid"');
    expect(pageSource).toContain('aria-labelledby="dlv-workbench-title"');
    expect(pageSource).toContain("Órdenes de entrega");
    expect(pageSource).toContain('aria-label="Buscar órdenes de entrega"');
    expect(pageSource).toContain("filterStatus");
    expect(pageSource).toContain("filterClient");
    expect(pageSource).toContain("filterArchive");
    expect(pageSource).toContain("filterOverdue");
    expect(pageSource).toContain("<Pagination currentPage={safePage} totalPages={totalPages} onPageChange={setPage} />");
    expect(pageSource).not.toContain("Listas para entregar");
    expect(pageSource).not.toContain("activeTab");
  });

  it("keeps the header notification dropdown without a deleted notifications destination", () => {
    expect(pageSource).toContain("NotificationCenter");
    expect(pageSource).not.toContain('onViewAll={() => setActiveTab("notifications")}');
    expect(pageSource).not.toContain("DesignerNotificationsModule");
    expect(pageSource).not.toContain("DeliveryProfileModule");
    expect(pageSource).not.toContain("Sidebar");
  });
});
