import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const pagePath = "src/pages/page-delivery.jsx";
const pageSource = readFileSync(pagePath, "utf8");

describe("Delivery notifications integration", () => {
  it("keeps the header notification dropdown without a removed inbox destination", () => {
    expect(pageSource).toContain("<NotificationCenter");
    expect(pageSource).toContain("unreadCount={notif.unreadCount}");
    expect(pageSource).toContain("onMarkAsRead={notif.markAsRead}");
    expect(pageSource).toContain("onMarkAllAsRead={notif.markAllAsRead}");
    expect(pageSource).not.toContain('onViewAll={() => setActiveTab("notifications")}');
    expect(pageSource).not.toContain('activeTab === "notifications"');
    expect(pageSource).not.toContain('activeTab === "profile"');
    expect(pageSource).not.toContain("DesignerNotificationsModule");
    expect(pageSource).not.toContain("DeliveryProfileModule");
    expect(pageSource).not.toContain("Sidebar");
  });

  it("does not render a separate mobile navigation or notification/profile pages", () => {
    const stylesPath = "src/css-components/page-delivery.css";
    const styles = readFileSync(stylesPath, "utf8");

    expect(pageSource).not.toContain('<nav className="pd-mobile-nav"');
    expect(pageSource).not.toContain("pd-mobile-nav-btn");
    expect(pageSource).toContain('className="pd-topbar dlv-topbar"');
    expect(styles).toContain(".dlv-topbar");
  });
});
