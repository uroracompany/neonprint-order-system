import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatusBadge } from "../components/ui/Badge";
import { getOrderStatusConfig, ORDER_STATUS } from "../utils/constants";


describe("Designer order status dots", () => {

  it.each([
    [ORDER_STATUS.PENDING],
    [ORDER_STATUS.IN_DESIGN],
    [ORDER_STATUS.CANCELLED],
    [ORDER_STATUS.IN_DELIVERED],
  ])("uses the canonical colored 5px dot for %s", (status) => {
    const { container } = render(<StatusBadge status={status} className="acm-badge" bordered />);
    const badge = container.querySelector(".acm-badge");
    const dot = badge.querySelector(".acm-badge-dot");

    expect(dot).toHaveClass("acm-badge-dot");
    expect(dot).toHaveStyle({ background: getOrderStatusConfig(status).dot });
    expect(badge).toHaveTextContent(getOrderStatusConfig(status).label);
  });
});
