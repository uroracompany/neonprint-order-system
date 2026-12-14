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

  it("shows the voucher inline and opens the centered viewer instead of a new tab", () => {
    render(<OrderDetailModal order={order} onClose={() => {}} onUpdateStatus={() => {}} />);

    const image = screen.getByRole("img", { name: "Voucher de la orden" });
    expect(image).toHaveAttribute("src", resolvedUrl);
    // Same card as Production/Caja: the image is not a link that leaves the app.
    expect(image.closest("a")).toBeNull();
    expect(screen.queryByText("private-production-design.pdf")).not.toBeInTheDocument();

    fireEvent.load(image);
    fireEvent.click(screen.getByRole("button", { name: "Ver voucher en grande" }));
    expect(openInNewTab).not.toHaveBeenCalled();
    expect(screen.getAllByRole("dialog").length).toBeGreaterThan(1);
  });

  it("does not render a broken preview when preview_image is absent", () => {
    render(
      <OrderDetailModal
        order={{ ...order, preview_image: null }}
        onClose={() => {}}
        onUpdateStatus={() => {}}
      />,
    );

    expect(screen.queryByRole("img", { name: "Voucher de la orden" })).not.toBeInTheDocument();
    expect(screen.queryByText("No hay voucher de la orden cargado.")).not.toBeInTheDocument();
    expect(screen.queryByText("private-production-design.pdf")).not.toBeInTheDocument();
  });

  it("does not add a name tooltip to other FileCard consumers by default", () => {
    render(<FileCard name="Generic file" />);

    expect(screen.getByText("Sin referencia")).not.toHaveAttribute("title");
    expect(screen.queryByText("Generic file")).not.toBeInTheDocument();
  });
});
