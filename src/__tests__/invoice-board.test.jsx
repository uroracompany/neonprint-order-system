// The list of invoices: Caja chooses cards or table, and Administración only has the table.
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../supabaseClient", () => ({ supabase: {} }));

import InvoiceBoard from "../components/invoices/InvoiceBoard";
import { INVOICE_LIST } from "../utils/invoiceView";

const list = { all: [], invoices: [], collectedToday: 0, creditBalance: 0, loaded: false, loading: true, failed: false, refresh: vi.fn() };
const open = (props) => render(<InvoiceBoard list={list} filters={INVOICE_LIST} onFiltersChange={vi.fn()} userId="yo" screen="facturas" onAction={vi.fn()} {...props} />);

describe("the list of invoices", () => {
  beforeEach(() => localStorage.clear());

  it("lets Caja choose how to see it", () => {
    open();
    expect(screen.getByLabelText("Cartas de facturas")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Forma de ver la lista" })).toBeInTheDocument();
  });

  it("is only a table in Administración, also for who had left it in cards", () => {
    localStorage.setItem("neonprint:view-mode:facturas:yo", "cards");
    open({ onlyTable: true });
    expect(screen.getByRole("table", { name: "Tabla de facturas" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ver en (cartas|tabla)/ })).not.toBeInTheDocument();
  });
});
