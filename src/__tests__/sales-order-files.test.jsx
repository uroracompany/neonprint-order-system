import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import SalesOrderFiles from "../components/orders/SalesOrderFiles";

const order = {
  id: "order-1",
  designer_id: "designer-1",
  created_by: "seller-1",
  order_production_files: [
    { id: "f1", url: "https://files.example.com/banner.pdf", filename: "banner.pdf", public_label: "Banner principal", production_area_code: "digital", status: "in_production" },
    { id: "f2", url: "https://files.example.com/vinil.pdf", filename: "vinil.pdf", public_label: "", production_area_code: "ploteo", status: "completed" },
  ],
};

describe("Sales order files (production style, status locked)", () => {
  it("lists each production file with its current status, area and download", () => {
    render(<SalesOrderFiles order={order} />);
    expect(screen.getByText("2 archivos")).toBeInTheDocument();
    const rows = screen.getAllByRole("article");
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText("Banner principal")).toBeInTheDocument();
    expect(within(rows[0]).getByText(/Estado actual:/)).toHaveTextContent("En producción");
    expect(within(rows[0]).getByText(/^Área:/)).toBeInTheDocument();
    expect(within(rows[0]).getByRole("link", { name: "Descargar Banner principal" })).toHaveAttribute("href", "https://files.example.com/banner.pdf");
    expect(within(rows[1]).getByText("vinil.pdf")).toBeInTheDocument();
  });

  it("never lets Sales change the production status", () => {
    render(<SalesOrderFiles order={order} />);
    for (const row of screen.getAllByRole("article")) {
      expect(row).toHaveClass("is-status-locked");
      const segments = within(row).getAllByRole("button");
      expect(segments.length).toBeGreaterThan(0);
      for (const segment of segments) expect(segment).toBeDisabled();
    }
    expect(screen.getByRole("button", { name: "Completado", pressed: true })).toBeDisabled();
  });

  it("explains when Diseño has not uploaded production files yet", () => {
    render(<SalesOrderFiles order={{ id: "order-2", order_production_files: [] }} />);
    expect(screen.getByText("0 archivos")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Diseño aún no ha subido los archivos de producción.");
  });
});
