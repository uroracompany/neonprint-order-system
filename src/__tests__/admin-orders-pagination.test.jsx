import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Pagination } from "../components/ui/Pagination";

const dashboardSource = readFileSync(
  resolve("src/pages/dashboard.jsx"),
  "utf8",
).replace(/\r\n/g, "\n");

describe("admin orders pagination", () => {
  it("requests server pages and passes the returned page on without local slicing", () => {
    expect(dashboardSource).toContain("pageSize: ORDERS_PER_PAGE,");
    expect(dashboardSource).toContain("setOrdersTotal(Number.isFinite(Number(result?.total))");
    expect(dashboardSource).toContain("Math.ceil(ordersTotal / ORDERS_PER_PAGE) || 1;");
    expect(dashboardSource).toContain("orders={orders}");
  });

  it("keeps previous, next and numbered navigation wired to page changes", async () => {
    const onPageChange = vi.fn();
    const user = userEvent.setup();

    render(<Pagination currentPage={2} totalPages={3} onPageChange={onPageChange} />);

    await user.click(screen.getByRole("button", { name: /Anterior/ }));
    await user.click(screen.getByRole("button", { name: "3" }));
    await user.click(screen.getByRole("button", { name: /Siguiente/ }));

    expect(onPageChange.mock.calls).toEqual([[1], [3], [3]]);
    expect(screen.getByRole("button", { name: "2" })).toHaveClass("active");
  });

  it("hides pagination when the filtered result fits on one page", () => {
    const { container } = render(
      <Pagination currentPage={1} totalPages={1} onPageChange={vi.fn()} />,
    );

    expect(container).toBeEmptyDOMElement();
  });
});
