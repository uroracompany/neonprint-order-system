import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BoardToast from "../components/workbench/BoardToast";
import { useRetry } from "../hooks/useRetry";
import { useToast } from "../hooks/useToast";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
const wait = (ms) => act(async () => { vi.advanceTimersByTime(ms); });

describe("short notices", () => {
  // A page whose two buttons say how it went.
  function Page() {
    const [toast, showToast] = useToast();
    return (
      <>
        <button type="button" onClick={() => showToast("Cambios guardados")}>bien</button>
        <button type="button" onClick={() => showToast("No se pudo guardar", "error")}>mal</button>
        <BoardToast toast={toast} />
      </>
    );
  }
  const press = (name) => fireEvent.click(screen.getByRole("button", { name }));

  it("take themselves away when it went well", async () => {
    render(<Page />);
    press("bien");
    expect(screen.queryByRole("button", { name: "Cerrar el aviso" })).not.toBeInTheDocument();
    await wait(2500);
    expect(screen.queryByText("Cambios guardados")).not.toBeInTheDocument();
  });

  it("stay when something failed, until they are closed or something else is said", async () => {
    render(<Page />);
    press("mal");
    await wait(60_000);
    expect(screen.getByText("No se pudo guardar")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar el aviso" }));
    expect(screen.queryByText("No se pudo guardar")).not.toBeInTheDocument();
    press("mal");
    press("bien");
    await wait(2500);
    expect(screen.queryByText(/guarda/)).not.toBeInTheDocument();
  });
});

describe("useRetry", () => {
  it("tries again a few times, each one later, and then stops", async () => {
    const retry = vi.fn();
    const hook = renderHook(({ failed }) => useRetry(failed, retry), { initialProps: { failed: true } });
    const failAgain = () => { hook.rerender({ failed: false }); hook.rerender({ failed: true }); };
    for (const seconds of [10, 30, 60]) {
      const before = retry.mock.calls.length;
      await wait(seconds * 1000 - 1);
      expect(retry).toHaveBeenCalledTimes(before);
      await wait(1);
      expect(retry).toHaveBeenCalledTimes(before + 1);
      failAgain();
    }
    await wait(600_000);
    expect(retry).toHaveBeenCalledTimes(3);
  });

  it("does nothing while nothing failed", async () => {
    const retry = vi.fn();
    renderHook(() => useRetry(false, retry));
    await wait(60_000);
    expect(retry).not.toHaveBeenCalled();
  });
});
