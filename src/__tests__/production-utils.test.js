import { describe, expect, it } from "vitest";
import { getProductionAreaForRole, PRODUCTION_FILE_STATUS } from "../utils/constants";
import { getProductionFiles } from "../utils/production";

describe("production file helpers", () => {
  it("maps producer roles to production areas", () => {
    expect(getProductionAreaForRole("digital_producer")).toBe("digital");
    expect(getProductionAreaForRole("dtf_producer")).toBe("dtf");
    expect(getProductionAreaForRole("ploteo_producer")).toBe("ploteo");
    expect(getProductionAreaForRole("seller")).toBeNull();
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
});
