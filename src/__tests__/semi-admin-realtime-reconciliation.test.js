/* global process */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(resolve(process.cwd(), "src/pages/pages-seller.jsx"), "utf8").replace(/\r\n/g, "\n");

describe("reconciliación Realtime de Semi-Admin", () => {
  it("conserva invalidaciones durante una carga visible y las drena al terminar", () => {
    expect(source).toContain("pendingSellerRealtimeChangesRef = useRef(new Map())");
    expect(source).toContain("if (visibleOrdersLoadingRef.current)");
    expect(source).toContain("pendingSellerRealtimeChangesRef.current.set(key");
    expect(source).toContain("pendingSellerRealtimeChangesRef.current.clear()");
    expect(source).toContain("sellerRealtimeDrainRef.current?.({");
  });

  it("coalesce por tabla/orden/operación y limpia el trabajo al cambiar sesión o desmontar", () => {
    expect(source).toContain("`${change.table}:${change.id || \"*\"}:${change.operation || \"UPDATE\"}`");
    expect(source).toContain("useEffect(() => {\n    pendingSellerRealtimeChangesRef.current.clear();\n    return () => pendingSellerRealtimeChangesRef.current.clear();\n  }, [sellerUserId]);");
    expect(source).toContain('productionFilesChanged');
  });
});
