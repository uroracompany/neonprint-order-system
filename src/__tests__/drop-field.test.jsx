import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import DropField from "../components/workbench/orderforms/DropField";
import UploadProgress from "../components/workbench/orderforms/UploadProgress";

const image = new File(["x"], "voucher.png", { type: "image/png" });
const dragged = { dataTransfer: { types: ["Files"], files: [image], items: [] } };

function setup(props = {}) {
  const onFiles = vi.fn();
  const { container } = render(<div role="dialog" aria-label="orden"><p>descripción</p><DropField kind="voucher" onFiles={onFiles} {...props} /></div>);
  const openFiles = vi.spyOn(container.querySelector('input[type="file"]'), "click").mockImplementation(() => {});
  return { onFiles, openFiles, box: screen.queryByRole("button", { name: /^Subir/ }) };
}

afterEach(() => vi.unstubAllGlobals());

describe("where files are put", () => {
  it("gets ready to paste with one click and opens the files with two", () => {
    const { box, openFiles } = setup();
    expect(screen.getByText("o haz doble clic para buscarlo en tu PC")).toBeInTheDocument();
    fireEvent.click(box, { detail: 1 });
    expect(box).toHaveFocus();
    expect(screen.getByText("Ahora pulsa Ctrl + V")).toBeInTheDocument();
    expect(openFiles).not.toHaveBeenCalled();
    fireEvent.doubleClick(box);
    expect(openFiles).toHaveBeenCalledOnce();
    fireEvent.blur(box);
    expect(screen.getByText("Arrastra o pega el voucher")).toBeInTheDocument();
  });

  it("opens the files with the keyboard and with one touch", () => {
    const { box, openFiles } = setup();
    fireEvent.click(box, { detail: 0 });
    expect(openFiles).toHaveBeenCalledOnce();
    fireEvent(box, Object.assign(new MouseEvent("pointerdown", { bubbles: true }), { pointerType: "touch" }));
    fireEvent.click(box, { detail: 1 });
    expect(openFiles).toHaveBeenCalledTimes(2);
  });

  it("speaks of touching where there is no mouse", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const { box } = setup();
    fireEvent.focus(box);
    expect(screen.getByText("Toca para elegirlo")).toBeInTheDocument();
  });

  it("takes what is pasted in it, and says when it is not an image", () => {
    const { box, onFiles } = setup();
    fireEvent.paste(box, { clipboardData: { files: [] } });
    expect(screen.getByText("Lo que copiaste no es una imagen.")).toBeInTheDocument();
    expect(onFiles).not.toHaveBeenCalled();
    fireEvent.paste(box, { clipboardData: { files: [image] } });
    expect(onFiles).toHaveBeenCalledOnce();
  });

  it("leaves what is pasted for the page that is on top", () => {
    const [below, above] = [vi.fn(), vi.fn()];
    render(<><div inert><DropField kind="voucher" takesPaste onFiles={below} /></div><DropField kind="receipt" takesPaste onFiles={above} /></>);
    fireEvent.paste(document.body, { clipboardData: { files: [image] } });
    expect(below).not.toHaveBeenCalled();
    expect(above).toHaveBeenCalledOnce();
  });

  it("lights up with a file over the window and takes it once", () => {
    const { onFiles } = setup({ wholeWindow: true });
    fireEvent.dragEnter(screen.getByText("descripción"), dragged);
    expect(screen.getByText("Suelta para subir el voucher")).toBeInTheDocument();
    fireEvent.drop(screen.getByText("descripción"), dragged);
    expect(onFiles).toHaveBeenCalledOnce();
    expect(screen.getByText("Arrastra o pega el voucher")).toBeInTheDocument();
  });

  it("changes what there is already", () => {
    const { onFiles, openFiles } = setup({ chosen: (open) => <button type="button" onClick={open}>Cambiar</button> });
    fireEvent.click(screen.getByRole("button", { name: "Cambiar" }));
    expect(openFiles).toHaveBeenCalledOnce();
    fireEvent.dragOver(screen.getByRole("button", { name: "Cambiar" }), dragged);
    expect(screen.getByText("Suelta para cambiar el voucher")).toBeInTheDocument();
    fireEvent.drop(screen.getByRole("button", { name: "Cambiar" }), dragged);
    expect(onFiles).toHaveBeenCalledOnce();
  });

  it("does nothing while it is disabled", () => {
    const { box, onFiles } = setup({ disabled: true, wholeWindow: true });
    expect(box).toBeDisabled();
    fireEvent.drop(screen.getByText("descripción"), dragged);
    expect(onFiles).not.toHaveBeenCalled();
  });
});

describe("a file on its way", () => {
  const show = (props) => render(<UploadProgress name="banner.png" size={2 * 1024 * 1024} {...props} />);

  it("says how much is left, and when it is ready", () => {
    const { rerender } = show({ progress: 50 });
    expect(screen.getByText("50%")).toBeInTheDocument();
    expect(screen.getByText("Subiendo · 1.0 MB de 2.0 MB")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
    rerender(<UploadProgress name="banner.png" size={2 * 1024 * 1024} status="done" />);
    expect(screen.getByText("Listo")).toBeInTheDocument();
  });

  it("shows why it failed, without a bar", () => {
    show({ status: "failed", error: "No se pudo subir el archivo." });
    expect(screen.getByRole("alert")).toHaveTextContent("No se pudo subir el archivo.");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });
});
