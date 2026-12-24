import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import LoginArt from "../components/login/LoginArt.jsx";

// jsdom has no AnimationEvent, so React listens for the prefixed name there.
const finishLeg = (container) => fireEvent(
  container.querySelector(".login-art-ticket"),
  new Event("webkitAnimationEnd", { bubbles: true }),
);

afterEach(() => vi.unstubAllGlobals());

describe("login illustration", () => {
  it("moves the order and the tracking one step per finished leg and starts over", () => {
    const { container } = render(<LoginArt />);
    expect(screen.getByText("Nueva orden")).toBeInTheDocument();

    finishLeg(container);
    finishLeg(container);
    expect(screen.getAllByText("En diseño")).toHaveLength(2);

    for (let leg = 0; leg < 4; leg += 1) finishLeg(container);
    expect(screen.getByText("Entregada")).toBeInTheDocument();
    expect(screen.getByText("Entregado")).toBeInTheDocument();

    finishLeg(container);
    expect(screen.getByText("Nueva orden")).toBeInTheDocument();
  });

  it("is a still picture of the delivered order with reduced motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const { container } = render(<LoginArt />);
    expect(screen.getByText("Entregada")).toBeInTheDocument();
    expect(container.querySelector(".login-art-ticket")).toBeNull();
  });
});
