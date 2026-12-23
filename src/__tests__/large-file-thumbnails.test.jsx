import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DesignerOrderFiles, { OrderFileThumbnail } from "../components/designer/DesignerOrderFiles";
import { MAX_REMOTE_THUMBNAIL_BYTES } from "../utils/fileThumbnail";

const { resolveOrderAssetUrl, useSecureFileUrl } = vi.hoisted(() => ({
  resolveOrderAssetUrl: vi.fn(),
  useSecureFileUrl: vi.fn(),
}));
vi.mock("../../supabaseClient", () => {
  const query = {
    select: () => query,
    eq: () => query,
    then: (resolve, reject) => Promise.resolve({ data: [], error: null }).then(resolve, reject),
  };
  return { supabase: { rpc: vi.fn(async () => ({ data: null, error: null })), from: () => query } };
});
vi.mock("../hooks/useSecureFileUrl", () => ({ useSecureFileUrl }));
vi.mock("../utils/fileAccess", async (importOriginal) => ({ ...await importOriginal(), resolveOrderAssetUrl }));
vi.mock("../utils/productionAssignmentOptions", () => ({
  loadActiveProducers: vi.fn(async () => []),
  loadProductionAreaOptions: vi.fn(async () => []),
}));

const designFile = (sizeBytes, id) => ({
  name: "banner.pdf",
  url: `r2://order-docs/${id}.pdf`,
  productionFile: { id: `row-${id}` },
  orderFile: { id, category: "design", size_bytes: sizeBytes },
});

describe("thumbnails of large files", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Rows start their thumbnail as soon as they mount.
    vi.stubGlobal("IntersectionObserver", undefined);
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false })));
    resolveOrderAssetUrl.mockResolvedValue("https://files.example/banner.pdf");
    useSecureFileUrl.mockReturnValue({ resolvedUrl: null, loading: false, error: null });
  });

  it("shows the file type in Designer without downloading the original", async () => {
    render(<DesignerOrderFiles orderId="order" files={[designFile(MAX_REMOTE_THUMBNAIL_BYTES, "large")]} editable />);

    expect(await screen.findByText("PDF")).toBeInTheDocument();
    expect(screen.queryByLabelText("Cargando vista previa")).not.toBeInTheDocument();
    expect(resolveOrderAssetUrl).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("treats a file stored in R2 as large when its size is unknown", async () => {
    render(<DesignerOrderFiles orderId="order" files={[designFile(undefined, "unknown")]} editable />);

    expect(await screen.findByText("PDF")).toBeInTheDocument();
    expect(resolveOrderAssetUrl).not.toHaveBeenCalled();
  });

  it("still builds the thumbnail of a smaller file", async () => {
    render(<DesignerOrderFiles orderId="order" files={[designFile(MAX_REMOTE_THUMBNAIL_BYTES - 1, "small")]} editable />);

    await waitFor(() => expect(fetch).toHaveBeenCalledWith("https://files.example/banner.pdf"));
  });

  it("does not request a large PDF for the Production and Sales thumbnail", () => {
    render(<OrderFileThumbnail url="r2://order-docs/banner.pdf" name="banner.pdf" sizeBytes={MAX_REMOTE_THUMBNAIL_BYTES} />);

    expect(screen.getByText("PDF")).toBeInTheDocument();
    expect(useSecureFileUrl).toHaveBeenCalledWith(null, { variant: "preview" });
  });

  it("keeps the light server preview of a large image", () => {
    render(<OrderFileThumbnail url="r2://order-docs/foto.png" name="foto.png" sizeBytes={MAX_REMOTE_THUMBNAIL_BYTES} />);

    expect(useSecureFileUrl).toHaveBeenCalledWith("r2://order-docs/foto.png", { variant: "preview" });
  });
});
