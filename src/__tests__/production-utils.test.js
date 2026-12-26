import { describe, expect, it } from "vitest";
import { getProductionAreaForRole, PRODUCTION_FILE_STATUS } from "../utils/constants";
import {
  buildProductionFileRows,
  getParticipatingProductionAreaCodes,
  getProductionFiles,
  hasUnclassifiedProductionFiles,
} from "../utils/production";

describe("production file helpers", () => {
  it("maps producer roles to production areas", () => {
    expect(getProductionAreaForRole("digital_producer")).toBe("digital");
    expect(getProductionAreaForRole("dtf_producer")).toBe("dtf");
    expect(getProductionAreaForRole("ploteo_producer")).toBe("ploteo");
    expect(getProductionAreaForRole("seller")).toBeNull();
  });

  it("detects participating production areas from classified files only", () => {
    const files = [
      { id: "1", url: "https://example.com/digital.pdf", production_area_code: "digital" },
      { id: "2", url: "https://example.com/digital-2.pdf", production_area_code: "digital" },
      { id: "3", url: "https://example.com/dtf.pdf", production_area_code: "dtf" },
      { id: "4", url: "https://example.com/unclassified.pdf", production_area_code: null },
    ];

    expect(getParticipatingProductionAreaCodes(files)).toEqual(["digital", "dtf"]);
    expect(hasUnclassifiedProductionFiles(files)).toBe(true);
  });

  it("normalizes legacy order files when no production rows exist", () => {
    const files = getProductionFiles({
      order_file_url: JSON.stringify(["https://example.com/legacy.pdf"]),
    });

    expect(files).toEqual([
      expect.objectContaining({
        url: "https://example.com/legacy.pdf",
        production_area_code: null,
        status: PRODUCTION_FILE_STATUS.PENDING,
        isLegacy: true,
      }),
    ]);
  });

  it("builds production file rows with optional public tracking labels", () => {
    const rows = buildProductionFileRows({
      orderId: "order-1",
      urls: ["https://example.com/banner.pdf", "https://example.com/dtf.pdf"],
      files: [{ name: "banner.pdf" }, { name: "dtf.pdf" }],
      areaCodes: ["digital", "dtf"],
      publicLabels: ["Banner principal", "  "],
      userId: "user-1",
    });

    expect(rows).toEqual([
      expect.objectContaining({
        public_label: "Banner principal",
        production_area_code: "digital",
      }),
      expect.objectContaining({
        public_label: null,
        production_area_code: "dtf",
      }),
    ]);
  });
});
