import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { OrderDetailModal } from "../pages/page-delivery.jsx";
import FileCard from "../components/FileCard.jsx";
import { useSecureFileUrl } from "../hooks/useSecureFileUrl";
import { supabase } from "../../supabaseClient";

vi.mock("../../supabaseClient", () => ({
  supabase: {
    from: vi.fn(),
    rpc: vi.fn(),
  },
}));

vi.mock("../hooks/useSecureFileUrl", () => ({
  useSecureFileUrl: vi.fn(),
}));

const order = {
  id: "12345678-1234-1234-1234-123456789abc",
  status: "in_Completed",
  payment_status: "pagado",
  client_name: "Cliente demo",
  description: "Orden de muestra",
  preview_image: "supabase://order-previews/orders/order-1/work-preview.webp",
  order_production_files: [{
    id: "production-file-1",
    filename: "private-production-design.pdf",
    url: "supabase://order-docs/private-production-design.pdf",
  }],
};

describe("Delivery order preview", () => {
  const openInNewTab = vi.fn();
  const resolvedUrl = "https://signed.example.test/work-preview.webp";

  beforeEach(() => {
    openInNewTab.mockReset();
    supabase.from.mockImplementation(() => {
      const query = {
        select: () => query,
        eq: () => query,
        in: () => query,
        then: (resolve, reject) => Promise.resolve({ data: [], error: null }).then(resolve, reject),
        finally: (callback) => Promise.resolve({ data: [], error: null }).finally(callback),
      };
      return query;
    });
    useSecureFileUrl.mockReturnValue({
      resolvedUrl,
      loading: false,
      error: null,
      openInNewTab,
    });
  });

  it("shows the secure work preview inline and opens it through the secure link", () => {
    render(<OrderDetailModal order={order} onClose={() => {}} onUpdateStatus={() => {}} />);

    const image = screen.getByRole("img", { name: "Imagen de orden de trabajo" });
    expect(image).toHaveAttribute("src", resolvedUrl);
    const link = image.closest("a");
    expect(link).toHaveAttribute("href", resolvedUrl);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.queryByText("private-production-design.pdf")).not.toBeInTheDocument();

    fireEvent.click(link);
    expect(openInNewTab).toHaveBeenCalledWith("work-preview.webp");
  });

  it("does not render a broken preview when preview_image is absent", () => {
    render(
      <OrderDetailModal
        order={{ ...order, preview_image: null }}
        onClose={() => {}}
        onUpdateStatus={() => {}}
      />,
    );

    expect(screen.queryByRole("img", { name: "Imagen de orden de trabajo" })).not.toBeInTheDocument();
    expect(screen.queryByText("private-production-design.pdf")).not.toBeInTheDocument();
  });

  it("does not add a name tooltip to other FileCard consumers by default", () => {
    render(<FileCard name="Generic file" />);

    expect(screen.getByText("Sin referencia")).not.toHaveAttribute("title");
    expect(screen.queryByText("Generic file")).not.toBeInTheDocument();
  });
});
