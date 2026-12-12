import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../supabaseClient", () => ({ supabase: { rpc: vi.fn() } }));
vi.mock("../hooks/useSecureFileUrl", () => ({
  useSecureFileUrl: () => ({ resolvedUrl: null, loading: false, error: null }),
}));
vi.mock("../utils/productionAssignmentOptions", () => ({
  loadActiveProducers: vi.fn().mockResolvedValue([]),
  loadProductionAreaOptions: vi.fn().mockResolvedValue([{ code: "plotter", label: "Ploteo" }]),
}));

import DesignerOrderFiles from "../components/designer/DesignerOrderFiles";

describe("Designer order files layout", () => {
  it("shows a compact list without search, add button or visible filename", async () => {
    render(
      <DesignerOrderFiles
        orderId="order-1"
        files={[
          { id: "file-1", url: "file-1.pdf", name: "Banner final.pdf", public_label: "Arte banner", production_area_code: "plotter" },
          { id: "file-2", url: "file-2.png", name: "Referencia.png" },
        ]}
      />,
    );

    expect(screen.getByText("2 archivos de producción")).toBeInTheDocument();
    expect(screen.getByText("Guardado automático")).toBeInTheDocument();
    expect(screen.queryByText(/configurados/)).not.toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.queryByText("Agregar archivos")).not.toBeInTheDocument();
    expect(screen.queryByText("Banner final.pdf")).not.toBeInTheDocument();
    expect(await screen.findByDisplayValue("Arte banner")).toBeInTheDocument();
  });
});
