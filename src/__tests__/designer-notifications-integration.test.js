/* global process */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const readProjectFile = (path) => readFileSync(join(process.cwd(), path), "utf8");

describe("designer notifications tab integration", () => {
  it("adds the notifications tab with the unread badge and renders the inbox module", () => {
    const page = readProjectFile("src/pages/page-designer.jsx");

    // Notifications live in the topbar NotificationCenter bell (no dedicated tab/inbox page any more).
    expect(page).toContain('import NotificationCenter from "../components/NotificationCenter"');
    expect(page).toContain("<NotificationCenter");
    expect(page).toContain("unreadCount={notif.unreadCount}");
    expect(page).not.toContain('activeTab === "notifications"');
    expect(page).not.toContain("<DesignerNotificationsModule");
  });
});
