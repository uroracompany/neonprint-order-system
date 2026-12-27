import { useRef, useState } from "react";
import { act, createEvent, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { adminApiFetch } from "../utils/adminApi";
import FileUploadZone from "../components/ui/FileUploadZone";

vi.mock("../utils/adminApi", () => ({
  adminApiFetch: vi.fn(),
}));

const imageFile = (name = "preview.png") => new File(["img"], name, { type: "image/png" });

describe("FileUploadZone", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("no abre el selector al hacer click en el contenedor dashed", () => {
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, "click");
    render(<FileUploadZone mode="image" buttonLabel="Subir imagen" onFilesAccepted={vi.fn()} />);

    const zone = screen.getByRole("group", { name: "Subir imagen" });
    fireEvent.click(zone);

    expect(clickSpy).not.toHaveBeenCalled();
    expect(zone).toHaveFocus();
    expect(zone).toHaveClass("is-focused");
    clickSpy.mockRestore();
  });

  it("abre el selector solo con el boton interno", () => {
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, "click");
    render(<FileUploadZone mode="image" buttonLabel="Subir imagen" onFilesAccepted={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Subir imagen" }));

    expect(clickSpy).toHaveBeenCalledTimes(1);
    clickSpy.mockRestore();
  });

  it("enfoca la zona con un clic y abre el selector con doble clic", () => {
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, "click");
    const { container } = render(
      <FileUploadZone
        mode="image"
        doubleClickToSelect
        buttonLabel="Pega o arrastra tu voucher aquí"
        onFilesAccepted={vi.fn()}
      >
        <span>Pega o arrastra tu voucher aquí</span>
      </FileUploadZone>
    );

    const zone = screen.getByRole("button", { name: "Pega o arrastra tu voucher aquí" });
    fireEvent.click(zone);
    expect(clickSpy).not.toHaveBeenCalled();
    expect(zone).toHaveFocus();
    fireEvent.doubleClick(zone);

    const clickCount = clickSpy.mock.calls.length;
    clickSpy.mockRestore();
    expect(clickCount).toBe(1);
    expect(container.querySelector(".file-upload-zone__button")).not.toBeInTheDocument();
    expect(container.querySelector(".file-upload-zone__icon")).not.toBeInTheDocument();
  });

  it("expone el estado inválido y el mensaje asociado en la zona accesible", () => {
    render(
      <>
        <FileUploadZone
          mode="image"
          doubleClickToSelect
          aria-label="Voucher de la orden"
          ariaInvalid
          aria-describedby="voucher-error"
          onFilesAccepted={vi.fn()}
        />
        <p id="voucher-error">Debes adjuntar el Voucher de la orden.</p>
      </>
    );

    const zone = screen.getByRole("button", { name: "Voucher de la orden" });
    expect(zone).toHaveAttribute("aria-invalid", "true");
    expect(zone).toHaveAttribute("aria-describedby", "voucher-error");
  });

  it("abre el selector con Enter y Espacio como alternativa de teclado", () => {
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, "click");
    render(
      <FileUploadZone
        mode="image"
        doubleClickToSelect
        buttonLabel="Pega o arrastra tu voucher aquí"
        onFilesAccepted={vi.fn()}
      >
        <span>Pega o arrastra tu voucher aquí</span>
      </FileUploadZone>
    );

    const zone = screen.getByRole("button", { name: "Pega o arrastra tu voucher aquí" });
    fireEvent.keyDown(zone, { key: "Enter" });
    fireEvent.keyDown(zone, { key: " " });

    const clickCount = clickSpy.mock.calls.length;
    clickSpy.mockRestore();
    expect(clickCount).toBe(2);
  });

  it("conserva la carga por pegado en la variante clickeable", () => {
    const onFilesAccepted = vi.fn();
    render(
      <FileUploadZone mode="image" doubleClickToSelect onFilesAccepted={onFilesAccepted}>
        <span>Voucher</span>
      </FileUploadZone>
    );

    fireEvent.paste(screen.getByRole("button"), {
      clipboardData: { files: [imageFile()] },
    });

    expect(onFilesAccepted).toHaveBeenCalledWith(
      [expect.any(File)],
      expect.objectContaining({ source: "paste", showError: expect.any(Function) })
    );
  });

  it("conserva la carga por arrastre en la variante clickeable", () => {
    const onFilesAccepted = vi.fn();
    render(
      <FileUploadZone mode="image" doubleClickToSelect onFilesAccepted={onFilesAccepted}>
        <span>Voucher</span>
      </FileUploadZone>
    );
    const zone = screen.getByRole("button");

    fireEvent.dragOver(zone, { dataTransfer: { files: [imageFile()] } });
    fireEvent.drop(zone, { dataTransfer: { files: [imageFile()] } });

    expect(onFilesAccepted).toHaveBeenCalledWith(
      [expect.any(File)],
      expect.objectContaining({ source: "drop", showError: expect.any(Function) })
    );
  });

  it("mantiene la validacion de imagenes en la variante clickeable", () => {
    const onFilesAccepted = vi.fn();
    const onError = vi.fn();
    const { container } = render(
      <FileUploadZone mode="image" doubleClickToSelect onFilesAccepted={onFilesAccepted} onError={onError}>
        <span>Voucher</span>
      </FileUploadZone>
    );

    fireEvent.change(container.querySelector("input[type='file']"), {
      target: { files: [new File(["pdf"], "documento.pdf", { type: "application/pdf" })] },
    });

    expect(onFilesAccepted).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith(expect.stringContaining("no es una imagen"), { source: "picker" });
  });

  it("acepta archivo valido desde paste", () => {
    const onFilesAccepted = vi.fn();
    render(<FileUploadZone mode="image" buttonLabel="Subir imagen" onFilesAccepted={onFilesAccepted} />);

    fireEvent.paste(screen.getByRole("group", { name: "Subir imagen" }), {
      clipboardData: { files: [imageFile()] },
    });

    expect(onFilesAccepted).toHaveBeenCalledWith(
      [expect.any(File)],
      expect.objectContaining({ source: "paste", showError: expect.any(Function) })
    );
  });

  it("acepta archivo valido desde drag and drop", () => {
    const onFilesAccepted = vi.fn();
    render(<FileUploadZone mode="image" buttonLabel="Subir imagen" onFilesAccepted={onFilesAccepted} />);

    const zone = screen.getByRole("group", { name: "Subir imagen" });
    fireEvent.click(zone);
    fireEvent.dragOver(zone, {
      dataTransfer: { files: [imageFile()] },
    });

    expect(zone).toHaveFocus();
    expect(zone).toHaveClass("is-focused");
    expect(zone).toHaveClass("is-drag-over");

    fireEvent.drop(zone, {
      dataTransfer: { files: [imageFile()] },
    });

    expect(onFilesAccepted).toHaveBeenCalledWith(
      [expect.any(File)],
      expect.objectContaining({ source: "drop", showError: expect.any(Function) })
    );
    expect(zone).toHaveClass("is-focused");
    expect(zone).not.toHaveClass("is-drag-over");
  });

  it("drag leave retira drag-over pero mantiene foco activo", () => {
    render(<FileUploadZone mode="image" buttonLabel="Subir imagen" onFilesAccepted={vi.fn()} />);

    const zone = screen.getByRole("group", { name: "Subir imagen" });
    fireEvent.click(zone);
    fireEvent.dragOver(zone, {
      dataTransfer: { files: [imageFile()] },
    });
    expect(zone).toHaveClass("is-drag-over");

    fireEvent.dragLeave(zone, { relatedTarget: null });

    expect(zone).toHaveFocus();
    expect(zone).toHaveClass("is-focused");
    expect(zone).not.toHaveClass("is-drag-over");
  });

  it("acepta imagen arrastrada desde otra pestaña cuando el navegador entrega una URL", async () => {
    const onFilesAccepted = vi.fn();
    adminApiFetch.mockResolvedValue({
      response: { ok: true },
      result: {
        fileName: "imagen.png",
        contentType: "image/png",
        base64: btoa("img"),
      },
    });
    render(<FileUploadZone mode="image" buttonLabel="Subir imagen" onFilesAccepted={onFilesAccepted} />);

    fireEvent.drop(screen.getByRole("group", { name: "Subir imagen" }), {
      dataTransfer: {
        files: [],
        items: [],
        getData: (type) => (type === "text/uri-list" ? "https://example.com/imagen.png" : ""),
      },
    });

    await waitFor(() => {
      expect(onFilesAccepted).toHaveBeenCalledWith(
        [expect.any(File)],
        expect.objectContaining({ source: "drop", showError: expect.any(Function) })
      );
    });
    expect(onFilesAccepted.mock.calls[0][0][0].name).toBe("imagen.png");
    expect(adminApiFetch).toHaveBeenCalledWith("/api/files", {
      action: "import-url",
      url: "https://example.com/imagen.png",
      mode: "image",
    });
    adminApiFetch.mockReset();
  });

  it("muestra error si la imagen arrastrada desde otra pestaña no se puede importar", async () => {
    const onFilesAccepted = vi.fn();
    const onError = vi.fn();
    adminApiFetch.mockResolvedValue({
      response: { ok: false },
      result: { error: "No se pudo descargar la imagen remota." },
    });
    render(
      <FileUploadZone
        mode="image"
        buttonLabel="Subir imagen"
        onFilesAccepted={onFilesAccepted}
        onError={onError}
      />
    );

    fireEvent.drop(screen.getByRole("group", { name: "Subir imagen" }), {
      dataTransfer: {
        files: [],
        items: [],
        getData: (type) => (type === "text/uri-list" ? "https://example.com/bloqueada.png" : ""),
      },
    });

    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith(expect.stringContaining("No se pudo descargar"), { source: "drop" });
    });
    expect(onFilesAccepted).not.toHaveBeenCalled();
    adminApiFetch.mockReset();
  });

  it("rechaza archivo invalido y no cambia estado externo", () => {
    const onFilesAccepted = vi.fn();
    const onError = vi.fn();
    const { container } = render(
      <FileUploadZone mode="image" buttonLabel="Subir imagen" onFilesAccepted={onFilesAccepted} onError={onError} />
    );

    fireEvent.change(container.querySelector("input[type='file']"), {
      target: { files: [new File(["pdf"], "documento.pdf", { type: "application/pdf" })] },
    });

    expect(onFilesAccepted).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith(expect.stringContaining("no es una imagen"), { source: "picker" });
  });

  it("muestra un unico error interno y lo oculta automaticamente despues de 10 segundos", () => {
    vi.useFakeTimers();
    const { container } = render(
      <FileUploadZone mode="image" buttonLabel="Subir imagen" onFilesAccepted={vi.fn()} />
    );

    fireEvent.change(container.querySelector("input[type='file']"), {
      target: { files: [new File(["pdf"], "documento.pdf", { type: "application/pdf" })] },
    });

    expect(screen.getAllByText(/no es una imagen/i)).toHaveLength(1);

    act(() => {
      vi.advanceTimersByTime(9999);
    });
    expect(screen.getByText(/no es una imagen/i)).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByText(/no es una imagen/i)).not.toBeInTheDocument();
  });

  it("reinicia el temporizador cuando llega un nuevo error", () => {
    vi.useFakeTimers();
    const { container } = render(
      <FileUploadZone mode="image" buttonLabel="Subir imagen" onFilesAccepted={vi.fn()} />
    );
    const input = container.querySelector("input[type='file']");

    fireEvent.change(input, {
      target: { files: [new File(["pdf"], "documento.pdf", { type: "application/pdf" })] },
    });
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    fireEvent.change(input, {
      target: { files: [new File(["txt"], "nota.txt", { type: "text/plain" })] },
    });
    act(() => {
      vi.advanceTimersByTime(9999);
    });

    expect(screen.getByText(/no es una imagen/i)).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByText(/no es una imagen/i)).not.toBeInTheDocument();
  });

  it("permite mostrar errores posteriores desde onFilesAccepted dentro de la FileZone", () => {
    const { container } = render(
      <FileUploadZone
        mode="image"
        buttonLabel="Subir imagen"
        onFilesAccepted={(files, { showError }) => {
          expect(files).toHaveLength(1);
          showError("Error posterior de validacion");
        }}
      />
    );

    fireEvent.change(container.querySelector("input[type='file']"), {
      target: { files: [imageFile()] },
    });

    expect(screen.getAllByText("Error posterior de validacion")).toHaveLength(1);
  });

  it("muestra externalError dentro de la FileZone y lo oculta despues de 10 segundos", () => {
    vi.useFakeTimers();
    render(
      <FileUploadZone
        mode="image"
        buttonLabel="Subir imagen"
        onFilesAccepted={vi.fn()}
        externalError="Error de subida"
        externalErrorKey={1}
      />
    );

    expect(screen.getAllByText("Error de subida")).toHaveLength(1);

    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(screen.queryByText("Error de subida")).not.toBeInTheDocument();
  });

  it("externalErrorKey permite mostrar nuevamente el mismo mensaje", () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <FileUploadZone
        mode="image"
        buttonLabel="Subir imagen"
        onFilesAccepted={vi.fn()}
        externalError="Error repetido"
        externalErrorKey={1}
      />
    );

    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(screen.queryByText("Error repetido")).not.toBeInTheDocument();

    rerender(
      <FileUploadZone
        mode="image"
        buttonLabel="Subir imagen"
        onFilesAccepted={vi.fn()}
        externalError="Error repetido"
        externalErrorKey={2}
      />
    );

    expect(screen.getAllByText("Error repetido")).toHaveLength(1);
  });

  it("un picker oculto revela solo el error interno cuando recibe externalError", () => {
    render(
      <FileUploadZone
        mode="image"
        className="file-upload-zone--hidden-picker"
        buttonLabel="Cambiar recibo"
        onFilesAccepted={vi.fn()}
        externalError="No se pudo subir"
        externalErrorKey={1}
      />
    );

    const zone = screen.getByRole("group", { name: "Cambiar recibo" });
    expect(zone).toHaveClass("is-error");
    expect(screen.getAllByText("No se pudo subir")).toHaveLength(1);
  });

  it("keeps a hidden picker out of keyboard and accessibility flow but announces its visible error", () => {
    const props = {
      mode: "image",
      className: "file-upload-zone--hidden-picker",
      buttonLabel: "Cambiar recibo",
      onFilesAccepted: vi.fn(),
    };
    const { container, rerender } = render(<FileUploadZone {...props} />);
    const zone = container.querySelector(".file-upload-zone--hidden-picker");
    const button = zone.querySelector(".file-upload-zone__button");

    expect(zone).toHaveAttribute("aria-hidden", "true");
    expect(zone).toHaveAttribute("tabindex", "-1");
    expect(button).toHaveAttribute("tabindex", "-1");

    rerender(<FileUploadZone {...props} externalError="No se pudo subir" externalErrorKey={1} />);

    expect(zone).not.toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("No se pudo subir");
  });

  it("replaceMode reemplaza la preview", () => {
    function PreviewHarness() {
      const [fileName, setFileName] = useState("actual.png");
      return (
        <>
          <span data-testid="preview-name">{fileName}</span>
          <FileUploadZone
            mode="image"
            replaceMode
            buttonLabel="Cambiar imagen"
            onFilesAccepted={([file]) => setFileName(file.name)}
          />
        </>
      );
    }

    const { container } = render(<PreviewHarness />);
    fireEvent.change(container.querySelector("input[type='file']"), {
      target: { files: [imageFile("nueva.png")] },
    });

    expect(screen.getByTestId("preview-name")).toHaveTextContent("nueva.png");
  });

  it("expone la experiencia estandar con boton Seleccionar desde el ordenador", () => {
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, "click");
    render(
      <FileUploadZone
        mode="image"
        replaceMode
        buttonLabel="Seleccionar desde el ordenador"
        hint="PNG, JPG, JPEG, WebP, GIF, HEIC o HEIF. Max. 10 MB"
        onFilesAccepted={vi.fn()}
      />
    );

    const zone = screen.getByRole("group", { name: "Seleccionar desde el ordenador" });
    const button = screen.getByRole("button", { name: "Seleccionar desde el ordenador" });

    expect(zone).toHaveClass("file-upload-zone--standard");
    expect(zone).not.toHaveClass("file-upload-zone--compact");
    expect(screen.getByText(/Max\. 10 MB/i)).toBeInTheDocument();

    fireEvent.click(zone);
    expect(zone).toHaveFocus();
    expect(zone).toHaveClass("is-focused");
    expect(clickSpy).not.toHaveBeenCalled();

    fireEvent.click(button);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    clickSpy.mockRestore();
  });

  it("expone variante compacta para recibos sin convertir todo el contenedor en boton", () => {
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, "click");
    render(
      <FileUploadZone
        mode="image"
        variant="compact"
        buttonLabel="Subir imagen del recibo"
        onFilesAccepted={vi.fn()}
      />
    );

    const zone = screen.getByRole("group", { name: "Subir imagen del recibo" });
    expect(zone).toHaveClass("file-upload-zone--compact");
    expect(screen.getByRole("button", { name: "Subir imagen del recibo" }).querySelector("svg")).toBeTruthy();

    fireEvent.click(zone);
    expect(clickSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Subir imagen del recibo" }));
    expect(clickSpy).toHaveBeenCalledTimes(1);
    clickSpy.mockRestore();
  });

  it("propaga requerido y descripcion al control de carga cuando se solicitan", () => {
    const { container } = render(
      <>
        <p id="receipt-requirement">Adjunta una imagen del comprobante.</p>
        <FileUploadZone
          mode="image"
          buttonLabel="Seleccionar comprobante"
          required
          aria-describedby="receipt-requirement"
          onFilesAccepted={vi.fn()}
        />
      </>
    );

    const group = screen.getByRole("group", { name: "Seleccionar comprobante" });
    const button = screen.getByRole("button", { name: "Seleccionar comprobante" });
    const input = container.querySelector("input[type='file']");
    expect(group).toHaveAttribute("aria-required", "true");
    expect(group).toHaveAttribute("aria-describedby", "receipt-requirement");
    expect(button).toHaveAttribute("aria-describedby", "receipt-requirement");
    expect(input).toBeRequired();
    expect(input).toHaveAttribute("aria-describedby", "receipt-requirement");
  });
});

describe("FileUploadZone drop scope", () => {
  const pdfFile = () => new File(["pdf"], "doc.pdf", { type: "application/pdf" });
  // `types` is what the browser exposes while dragging; the zone's own handlers do not check it.
  const fileDrag = () => ({ dataTransfer: { types: ["Files"], files: [pdfFile()] } });

  function ScopedZone({ onFilesAccepted, onScopeDragChange, disabled = false, withScope = true }) {
    const scopeRef = useRef(null);
    return (
      <section ref={scopeRef} data-testid="scope">
        <p data-testid="outside">fila de archivo</p>
        <FileUploadZone
          multiple
          doubleClickToSelect
          disabled={disabled}
          dropScopeRef={withScope ? scopeRef : undefined}
          onScopeDragChange={onScopeDragChange}
          onFilesAccepted={onFilesAccepted}
        >
          <span>zona</span>
        </FileUploadZone>
      </section>
    );
  }

  it("agrega un archivo soltado fuera del recuadro pero dentro del area ancha", () => {
    const onFilesAccepted = vi.fn();
    render(<ScopedZone onFilesAccepted={onFilesAccepted} />);

    fireEvent.drop(screen.getByTestId("outside"), fileDrag());

    expect(onFilesAccepted).toHaveBeenCalledTimes(1);
    expect(onFilesAccepted).toHaveBeenCalledWith(
      [expect.any(File)],
      expect.objectContaining({ source: "drop", showError: expect.any(Function) })
    );
  });

  it("no duplica el archivo cuando se suelta sobre el propio recuadro", () => {
    const onFilesAccepted = vi.fn();
    render(<ScopedZone onFilesAccepted={onFilesAccepted} />);

    fireEvent.drop(screen.getByRole("button"), fileDrag());

    expect(onFilesAccepted).toHaveBeenCalledTimes(1);
  });

  it("ignora arrastres que no son archivos y no cancela su comportamiento por defecto", () => {
    const onFilesAccepted = vi.fn();
    const onScopeDragChange = vi.fn();
    render(<ScopedZone onFilesAccepted={onFilesAccepted} onScopeDragChange={onScopeDragChange} />);
    const outside = screen.getByTestId("outside");
    const textDrag = { dataTransfer: { types: ["text/plain"], files: [] } };

    // fireEvent devuelve false cuando alguien llamo a preventDefault().
    expect(fireEvent.dragOver(outside, textDrag)).toBe(true);
    expect(fireEvent.drop(outside, textDrag)).toBe(true);

    expect(onScopeDragChange).not.toHaveBeenCalled();
    expect(onFilesAccepted).not.toHaveBeenCalled();
  });

  it("permite soltar (cancela dragover) solo cuando se arrastra un archivo real", () => {
    render(<ScopedZone onFilesAccepted={vi.fn()} />);

    expect(fireEvent.dragOver(screen.getByTestId("outside"), fileDrag())).toBe(false);
  });

  it("marca el estado de arrastre mientras el archivo esta sobre el area y lo limpia al salir y al soltar", () => {
    const onScopeDragChange = vi.fn();
    render(<ScopedZone onFilesAccepted={vi.fn()} onScopeDragChange={onScopeDragChange} />);
    const outside = screen.getByTestId("outside");
    const zoneEl = screen.getByRole("button");

    fireEvent.dragEnter(outside, fileDrag());
    expect(onScopeDragChange).toHaveBeenLastCalledWith(true);
    expect(zoneEl).toHaveClass("is-scope-drag-over");

    // Pasar a un hijo del area no la desactiva (sin parpadeo).
    // jsdom has no DragEvent, so fireEvent drops `relatedTarget`: define it on the event explicitly.
    const leaveToChild = createEvent.dragLeave(outside);
    Object.defineProperty(leaveToChild, "relatedTarget", { value: zoneEl });
    fireEvent(outside, leaveToChild);
    expect(zoneEl).toHaveClass("is-scope-drag-over");

    fireEvent.dragLeave(outside, { relatedTarget: null });
    expect(onScopeDragChange).toHaveBeenLastCalledWith(false);
    expect(zoneEl).not.toHaveClass("is-scope-drag-over");

    fireEvent.dragOver(outside, fileDrag());
    expect(onScopeDragChange).toHaveBeenLastCalledWith(true);
    fireEvent.drop(outside, fileDrag());
    expect(onScopeDragChange).toHaveBeenLastCalledWith(false);
    expect(zoneEl).not.toHaveClass("is-scope-drag-over");
  });

  it("no registra el area ancha si la zona esta deshabilitada", () => {
    const onFilesAccepted = vi.fn();
    render(<ScopedZone onFilesAccepted={onFilesAccepted} disabled />);
    const outside = screen.getByTestId("outside");

    expect(fireEvent.dragOver(outside, fileDrag())).toBe(true);
    fireEvent.drop(outside, fileDrag());

    expect(onFilesAccepted).not.toHaveBeenCalled();
  });

  it("sin dropScopeRef se comporta como antes: soltar fuera del recuadro no agrega nada", () => {
    const onFilesAccepted = vi.fn();
    render(<ScopedZone onFilesAccepted={onFilesAccepted} withScope={false} />);

    fireEvent.drop(screen.getByTestId("outside"), fileDrag());

    expect(onFilesAccepted).not.toHaveBeenCalled();
  });

  it("usa siempre el ultimo onFilesAccepted tras un re-render, sin cierres obsoletos", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<ScopedZone onFilesAccepted={first} />);
    rerender(<ScopedZone onFilesAccepted={second} />);

    fireEvent.drop(screen.getByTestId("outside"), fileDrag());

    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });

  it("retira los escuchadores al desmontar", () => {
    const onFilesAccepted = vi.fn();
    const { unmount } = render(<ScopedZone onFilesAccepted={onFilesAccepted} />);
    const scope = screen.getByTestId("scope");
    const remove = vi.spyOn(scope, "removeEventListener");

    unmount();

    for (const type of ["dragenter", "dragover", "dragleave", "drop"]) {
      expect(remove).toHaveBeenCalledWith(type, expect.any(Function));
    }
    fireEvent.drop(scope, fileDrag());
    expect(onFilesAccepted).not.toHaveBeenCalled();
  });
});

describe("FileUploadZone paste anywhere", () => {
  const image = new File(["x"], "voucher.png", { type: "image/png" });
  const paste = (target, files = [image]) => {
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "clipboardData", { value: { files } });
    target.dispatchEvent(event);
    return event;
  };
  const setup = () => {
    const [below, above] = [vi.fn(), vi.fn()];
    render(
      <>
        <div role="dialog" aria-label="abajo"><FileUploadZone variant="plain" pasteAnywhere mode="image" onFilesAccepted={below}><p>zona</p></FileUploadZone></div>
        <div role="dialog" aria-label="arriba">
          <textarea aria-label="nota" />
          <FileUploadZone variant="plain" pasteAnywhere mode="image" onFilesAccepted={above}><p>zona de arriba</p></FileUploadZone>
        </div>
      </>
    );
    return { below, above };
  };

  it("takes an image pasted in its own window, once", () => {
    const { below, above } = setup();
    paste(screen.getByRole("dialog", { name: "abajo" }));
    paste(screen.getByText("zona de arriba"));
    expect(below).toHaveBeenCalledOnce();
    expect(above).toHaveBeenCalledOnce();
  });

  it("gives what is pasted on the page to the window on top", () => {
    const { below, above } = setup();
    expect(paste(document.body).defaultPrevented).toBe(true);
    expect(above).toHaveBeenCalledOnce();
    expect(below).not.toHaveBeenCalled();
  });

  it("leaves alone what is pasted while writing, and the text", () => {
    const { below, above } = setup();
    expect(paste(screen.getByRole("textbox", { name: "nota" })).defaultPrevented).toBe(false);
    expect(paste(document.body, []).defaultPrevented).toBe(false);
    expect([below, above].some((spy) => spy.mock.calls.length)).toBe(false);
  });
});
