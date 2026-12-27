import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import filesHandler from "../../api/files.js";

const viteConfig = readFileSync(resolve("vite.config.js"), "utf8");
const filesApi = readFileSync(resolve("api/files.js"), "utf8");

function readActionMap(source, declaration) {
  const match = source.match(new RegExp(`const ${declaration} = \\{([\\s\\S]*?)\\n\\};`));
  expect(match).not.toBeNull();

  return Object.fromEntries(
    [...match[1].matchAll(/"([^"]+)":\s*(\w+)/g)].map(([, action, handler]) => [action, handler]),
  );
}

describe("file actions router parity", () => {
  it("exposes the same file actions in Vite development and the Vercel endpoint", () => {
    const localActions = readActionMap(viteConfig, "FILES_ACTIONS");
    const productionActions = readActionMap(filesApi, "ACTIONS");

    expect(localActions).toEqual(productionActions);
  });

  it("routes managed asset resolution through the authorized download handler", () => {
    const localActions = readActionMap(viteConfig, "FILES_ACTIONS");
    const productionActions = readActionMap(filesApi, "ACTIONS");

    expect(viteConfig).toContain("handleResolveOrderAssetDownload");
    expect(filesApi).toContain("handleResolveOrderAssetDownload");
    expect(localActions["resolve-download"]).toBe("handleResolveOrderAssetDownload");
    expect(productionActions["resolve-download"]).toBe("handleResolveOrderAssetDownload");
  });

  it("lets a whole shop open and send files from one address, with a limit for each instance", async () => {
    const call = async (action) => {
      const res = { status: vi.fn(() => res), setHeader: vi.fn(), json: vi.fn(() => res) };
      await filesHandler({ method: "POST", headers: { "x-vercel-forwarded-for": "203.0.113.7" }, body: { action } }, res);
      return res.status.mock.calls[0][0];
    };
    const countAllowed = async (action) => {
      let allowed = 0;
      while (await call(action) !== 429) allowed += 1;
      return allowed;
    };
    expect(await countAllowed("resolve-download")).toBe(120);
    vi.setSystemTime(Date.now() + 61_000);
    expect(await countAllowed("initiate-upload")).toBe(120);
    vi.useRealTimers();
  });

  it("keeps unknown actions rejected by both routers", () => {
    expect(viteConfig).toContain("if (!handler)");
    expect(filesApi).toContain("if (!handle)");
  });
});
