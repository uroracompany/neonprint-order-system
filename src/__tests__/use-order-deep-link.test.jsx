import { render } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { useOrderDeepLink } from "../hooks/useOrderDeepLink";

const Probe = ({ hookProps, onLocation }) => {
  onLocation(useLocation());
  useOrderDeepLink(hookProps);
  return null;
};

const setup = (url, props) => {
  const openOrder = vi.fn();
  const locations = [];
  render(
    <MemoryRouter initialEntries={[url]}>
      <Probe hookProps={{ ...props, openOrder }} onLocation={(value) => locations.push(value)} />
    </MemoryRouter>,
  );
  return { openOrder, search: () => locations.at(-1).search };
};

describe("useOrderDeepLink", () => {
  const orders = [{ id: "a" }, { id: "b" }];

  it("opens the requested order once the list is ready and removes the parameter", () => {
    const { openOrder, search } = setup("/delivery?orderId=b", { orders, ready: true });
    expect(openOrder).toHaveBeenCalledTimes(1);
    expect(openOrder).toHaveBeenCalledWith({ id: "b" });
    expect(search()).toBe("");
  });

  it("accepts the legacy ?order= parameter", () => {
    const { openOrder } = setup("/delivery?order=a", { orders, ready: true });
    expect(openOrder).toHaveBeenCalledWith({ id: "a" });
  });

  it("waits while the list is still loading and keeps the parameter", () => {
    const { openOrder, search } = setup("/quote?orderId=a", { orders: [], ready: false });
    expect(openOrder).not.toHaveBeenCalled();
    expect(search()).toBe("?orderId=a");
  });

  it("drops the parameter without opening anything when the order is not in the list, and tells the page", () => {
    const onMissing = vi.fn();
    const { openOrder, search } = setup("/quote?orderId=zzz", { orders, ready: true, onMissing });
    expect(onMissing).toHaveBeenCalledOnce();
    expect(openOrder).not.toHaveBeenCalled();
    expect(search()).toBe("");
  });
});
