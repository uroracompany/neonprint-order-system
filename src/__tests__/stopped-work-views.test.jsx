// What the other sections see of a work that Producción stopped (ADR 0019), and the marks that every list has beside the order.
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import OrderCard from "../components/workbench/orderboard/OrderCard";
import OrderTable from "../components/workbench/orderboard/OrderTable";
import SemiAdminCard from "../components/semi-admin/SemiAdminCard";
import { getAdminSummary, presentAdminOrder } from "../utils/adminOrderView";
import { getDesignerPage, presentDesignerOrder } from "../utils/designerOrderView";
import { getStoppedWork } from "../utils/orderStage";
import { getSellerPage, presentSellerOrder } from "../utils/sellerOrderView";
import { getSemiAdminPage, presentSemiAdminOrder } from "../utils/semiAdminOrderView";
import { NOW, makeWorkFile, makeWorkOrder } from "../test-utils/production-work";

vi.mock("../../supabaseClient", () => ({ supabase: {} }));

const stopped = (id, reason = "Máquina dañada") => makeWorkFile(id, { stop_reason: reason });
const orderWith = (...files) => makeWorkOrder({}, files);
const context = { actorId: "otra", names: {}, invoice: null, now: NOW };

describe("a stopped work in the other sections", () => {
  it("says how many and why, only while the order is in Producción", () => {
    expect(getStoppedWork(orderWith(makeWorkFile("a")))).toBeNull();
    expect(getStoppedWork(orderWith(makeWorkFile("a"), stopped("b")))).toEqual({ notice: "Un trabajo parado: Máquina dañada", title: "Un trabajo está parado", reason: "Máquina dañada" });
    expect(getStoppedWork(orderWith(stopped("a"), stopped("b"), stopped("c", "Falta material"))).notice).toBe("3 trabajos parados: Máquina dañada · Falta material");
    expect(getStoppedWork({ ...orderWith(stopped("a")), status: "in_Completed" })).toBeNull();
  });

  it("is what Ventas, Diseño, the Semi-Administrador and Administración read in the list and in the order", () => {
    const order = orderWith(stopped("a"), makeWorkFile("b"));
    const notice = "Un trabajo parado: Máquina dañada";
    const words = { title: "Un trabajo está parado", detail: "Máquina dañada" };

    // The list of Ventas only brings the files that are stopped.
    const seller = presentSellerOrder({ ...order, order_production_files: undefined, stopped_files: [{ id: "a", stop_reason: "Máquina dañada" }] }, { now: NOW });
    expect(seller.notice).toBe(notice);
    expect(getSellerPage(seller).summary).toMatchObject(words);
    const designer = presentDesignerOrder(order, { actorId: "monica", now: NOW });
    expect(designer.notice).toBe(notice);
    expect(getDesignerPage(designer, { actorId: "monica" }).summary).toMatchObject(words);
    const semiAdmin = presentSemiAdminOrder(order, context);
    expect(semiAdmin.holder.text).toBe(notice);
    expect(getSemiAdminPage(semiAdmin, context).summary).toMatchObject(words);
    const admin = presentAdminOrder(order, { now: NOW });
    expect(admin.holder.text).toBe(notice);
    expect(getAdminSummary(admin).detail).toBe(`${notice}.`);
  });

  it("goes after a file that waits for Diseño, which is for them to solve", () => {
    const order = orderWith(stopped("a"), makeWorkFile("b", { problem: "No abre" }));
    expect(presentDesignerOrder(order, { actorId: "monica", now: NOW }).notice).toContain("No abre");
  });
});

describe("marks beside the order", () => {
  const order = makeWorkOrder({ order_type: "orden 911", express: [{ name: "Logo" }] });

  it.each([
    ["a card", <OrderCard view={presentSellerOrder(order, { now: NOW })} onAction={() => {}} />],
    ["a table", <OrderTable views={[presentSellerOrder(order, { now: NOW })]} columns={["client"]} onAction={() => {}} />],
    ["a card of everybody", <SemiAdminCard view={presentSemiAdminOrder(order, context)} myName="Ana" onAction={() => {}} />],
  ])("says 911 and Express in %s", (_name, list) => {
    render(list);
    const open = within(screen.getByRole("button", { name: /Liga Norte/ }));
    expect(open.getByText("911")).toBeInTheDocument();
    expect(open.getByText("Express")).toBeInTheDocument();
  });

  it("says neither in an order without them", () => {
    render(<OrderCard view={presentSellerOrder(makeWorkOrder(), { now: NOW })} onAction={() => {}} />);
    expect(screen.queryByText(/911|Express/)).not.toBeInTheDocument();
  });
});
