import { act, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useOrderPage } from "../hooks/useOrderPage";

const spies = { onOpen: vi.fn(), onMissing: vi.fn() };
let page;
let navigate;

function List({ orders, ready, onRender }) {
  const page = useOrderPage({ orders, ready, ...spies });
  onRender(page, useNavigate());
  return <p>{page.order ? `${page.order.name} ${page.part || ""}` : "lista"}</p>;
}
const Address = () => <output>{useLocation().search}</output>;

const orders = [{ id: "a", name: "Aurora" }, { id: "b", name: "Marea" }];
const tree = (props) => <><List orders={orders} ready onRender={(...now) => { [page, navigate] = now; }} {...props} /><Address /></>;
// The place before the list, to see that going back does not leave it.
const setup = (url, props) => {
  const view = render(<MemoryRouter initialEntries={["/antes", url]}>{tree(props)}</MemoryRouter>);
  return { update: (next) => view.rerender(<MemoryRouter initialEntries={["/antes", url]}>{tree(next)}</MemoryRouter>) };
};
const shown = () => screen.getByRole("paragraph").textContent.trim();
const address = () => screen.getByRole("status").textContent;
const go = (step) => act(async () => step());

beforeEach(() => vi.clearAllMocks());

describe("useOrderPage", () => {
  it("opens the order of the address when the list is ready, once, and leaves it there", () => {
    const { update } = setup("/designer?orderId=b&vista=1", { orders: [], ready: false });
    expect(shown()).toBe("lista");
    expect(spies.onMissing).not.toHaveBeenCalled();
    update();
    update({ orders: [{ id: "b", name: "Marea nueva" }] });
    expect(shown()).toBe("Marea nueva");
    expect(spies.onOpen).toHaveBeenCalledExactlyOnceWith(orders[1]);
    expect(address()).toBe("?orderId=b&vista=1");
  });

  it("accepts the older name of the parameter", () => {
    setup("/designer?order=a");
    expect(shown()).toBe("Aurora");
  });

  it("gives the order its address, and the back button of the browser closes it", async () => {
    setup("/designer?vista=1");
    await go(() => page.open(orders[0], "files"));
    expect(shown()).toBe("Aurora files");
    expect(address()).toBe("?vista=1&orderId=a");
    await go(() => navigate(-1));
    expect(shown()).toBe("lista");
    expect(address()).toBe("?vista=1");
    await go(() => navigate(1));
    expect(shown()).toBe("Aurora files");
    expect(spies.onOpen).toHaveBeenCalledTimes(2);
  });

  it("goes back to the list also after passing from one order to another", async () => {
    setup("/designer");
    await go(() => page.open(orders[0]));
    await go(() => page.open(orders[1]));
    expect(shown()).toBe("Marea");
    await go(() => page.close());
    expect(shown()).toBe("lista");
    expect(address()).toBe("");
  });

  it("goes to the list when the order was opened with its link", async () => {
    setup("/designer?orderId=a");
    await go(() => page.close());
    expect(shown()).toBe("lista");
    expect(address()).toBe("");
  });

  it("says that the order is not in the list, and goes to the list", () => {
    setup("/designer?orderId=de-otra-persona&vista=1");
    expect(spies.onMissing).toHaveBeenCalledOnce();
    expect(spies.onOpen).not.toHaveBeenCalled();
    expect(address()).toBe("?vista=1");
  });

  it("keeps an order that a refresh leaves out while it is open, not after", async () => {
    const { update } = setup("/designer");
    await go(() => page.open({ id: "nueva", name: "Recién creada" }));
    update();
    expect(shown()).toBe("Recién creada");
    expect(spies.onMissing).not.toHaveBeenCalled();
    await go(() => page.close());
    await go(() => navigate(1));
    expect(spies.onMissing).toHaveBeenCalledOnce();
    expect(shown()).toBe("lista");
  });
});
