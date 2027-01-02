import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const service = vi.hoisted(() => ({ uploadDesignFile: vi.fn(), attachDesignFile: vi.fn(), configureDesignFile: vi.fn(), replaceDesignFile: vi.fn(), removeDesignFile: vi.fn(), answerFileProblem: vi.fn() }));
const team = vi.hoisted(() => ({ areas: vi.fn(), producers: vi.fn() }));
vi.mock("../../supabaseClient", () => ({ supabase: { supabaseUrl: "https://proyecto.example" } }));
vi.mock("../services/designerFilesService", () => service);
vi.mock("../utils/productionAssignmentOptions", () => ({ loadProductionTeam: async () => ({ areas: await team.areas(), producers: await team.producers() }) }));
vi.mock("../utils/fileThumbnail", async (original) => ({ ...await original(), createFileThumbnail: vi.fn(async () => null), createThumbnailFromUrl: vi.fn(async () => null) }));
vi.mock("../utils/orderFileThumbnails", async (original) => ({ ...await original(), loadOrderThumbnails: vi.fn(async () => []), saveOrderThumbnail: vi.fn() }));
vi.mock("../components/designer/DesignerAssetReviewDrawer", () => ({ default: ({ asset, centered }) => <p>{`Viendo ${asset.name}${centered ? " en el centro" : ""}`}</p> }));

import DesignerOrderFiles from "../components/designer/DesignerOrderFiles";
import { useDesignerFiles } from "../hooks/useDesignerFiles";
import { forgetKeptState } from "../hooks/useKeptState";
import { ORDER_ID, TEAM, makeDesignerOrder, makeFile } from "../test-utils/designer-orders";

const pdf = new File(["x"], "banner-frontal.pdf", { type: "application/pdf" });
const refresh = vi.fn();
const onUploadFailed = vi.fn();

function Files({ order, editable }) {
  const files = useDesignerFiles({ order, editable, refresh, onUploadFailed });
  return (
    <DesignerOrderFiles order={order} files={files} assignments={order.order_production_assignments} editable={editable} readiness={{ total: 2, ready: 1 }} />
  );
}
async function setup({ order = {}, files, editable = true } = {}) {
  const value = makeDesignerOrder(order, files);
  const view = render(<Files order={value} editable={editable} />);
  await waitFor(() => expect(team.producers).toHaveBeenCalled());

  return view;
}
const picker = (view) => view.container.querySelector('.file-upload-zone input[type="file"]');
const drop = (target) => fireEvent.drop(target, { dataTransfer: { types: ["Files"], files: [pdf], items: [] } });
const field = (what, file) => screen.getByLabelText(`${what} de ${file}`);
const choose = (what, file, value) => fireEvent.change(field(what, file), { target: { value } });
const press = (what, file, name) => fireEvent.click(within(field(what, file)).getByRole("button", { name }));
const ready = (element) => waitFor(() => expect(element()).toBeEnabled());
const fromMenu = (action, file = "banner.png") => {
  fireEvent.click(screen.getByRole("button", { name: `Más acciones de ${file}` }));
  fireEvent.click(screen.getByRole("menuitem", { name: action }));
};

beforeEach(() => {
  vi.resetAllMocks();
  forgetKeptState();
  vi.stubGlobal("IntersectionObserver", undefined);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  team.areas.mockResolvedValue(TEAM.areas);
  team.producers.mockResolvedValue(TEAM.producers);
  service.uploadDesignFile.mockResolvedValue({ fileId: "f1" });
});

describe("adding files", () => {
  it("adds each file as soon as it is chosen, and reads the order again", async () => {
    const view = await setup({ files: [] });
    fireEvent.change(picker(view), { target: { files: [pdf, new File(["y"], "logo.png", { type: "image/png" })] } });
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
    expect(service.uploadDesignFile.mock.calls.map(([orderId, file]) => [orderId, file.name])).toEqual([[ORDER_ID, "banner-frontal.pdf"], [ORDER_ID, "logo.png"]]);
    expect(service.attachDesignFile).toHaveBeenCalledWith(ORDER_ID, "f1", { isRetry: false });
    await waitFor(() => expect(screen.queryByText("banner-frontal.pdf")).not.toBeInTheDocument());
  });

  it.each([
    ["their card", () => screen.getByText("1 de 2 listos")],
    ["another file", () => field("Nombre", "banner.png")],
    ["its own place", () => screen.getByRole("button", { name: "Subir archivos" })],
  ])("takes once a file dropped on %s", async (_name, target) => {
    await setup();
    drop(target());
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(service.uploadDesignFile).toHaveBeenCalledOnce();
  });

  it("takes nothing in an order that cannot be changed", async () => {
    const view = await setup({ editable: false });
    expect(picker(view)).toBeNull();
    drop(screen.getByText("1 de 2 listos"));
    expect(service.uploadDesignFile).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Más acciones de banner.png" })).not.toBeInTheDocument();
    expect(await screen.findByText(/ · Ana Gil$/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver" }));
    expect(screen.getByText("Viendo banner.png en el centro")).toBeInTheDocument();
  });

  it("continues a failed upload where it stopped", async () => {
    service.attachDesignFile.mockRejectedValueOnce({ message: "duplicate key value violates unique constraint" });
    const view = await setup({ files: [] });
    fireEvent.change(picker(view), { target: { files: [pdf] } });
    expect(await screen.findByRole("alert")).not.toHaveTextContent("constraint");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(service.attachDesignFile).toHaveBeenCalledTimes(2));
    expect(service.attachDesignFile).toHaveBeenLastCalledWith(ORDER_ID, "f1", { isRetry: true });
    expect(service.uploadDesignFile).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("does not say that a file failed when it is in the order", async () => {
    service.attachDesignFile.mockRejectedValueOnce({ code: "57014", message: "canceling statement due to statement timeout" });
    const file = makeFile("banner-frontal.pdf");
    const view = await setup({ files: [] });
    fireEvent.change(picker(view), { target: { files: [pdf] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("El servidor está lento y no llegó a hacerlo");
    expect(refresh).toHaveBeenCalledWith(ORDER_ID);
    view.rerender(<Files order={makeDesignerOrder({}, [{ ...file, productionFile: { ...file.productionFile, order_file_id: "f1" } }])} editable />);
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeInTheDocument();
    expect(screen.getByText("banner-frontal.pdf")).toBeInTheDocument();
  });

  it("goes on uploading if the person leaves the order, and says there what failed", async () => {
    let fail;
    service.uploadDesignFile.mockReturnValue(new Promise((resolve, reject) => { fail = reject; }));
    const view = await setup({ files: [] });
    fireEvent.change(picker(view), { target: { files: [pdf] } });
    await waitFor(() => expect(service.uploadDesignFile).toHaveBeenCalled());
    view.unmount();
    fail(new Error("Failed to fetch"));
    await waitFor(() => expect(onUploadFailed).toHaveBeenCalledWith(expect.stringMatching(/^banner-frontal\.pdf: /)));
    await setup({ files: [] });
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("lets go of a failed upload", async () => {
    service.uploadDesignFile.mockRejectedValue(new Error("Failed to fetch"));
    const view = await setup({ files: [] });
    fireEvent.change(picker(view), { target: { files: [pdf] } });
    fireEvent.click(await screen.findByRole("button", { name: "Quitar" }));
    expect(screen.queryByText("banner-frontal.pdf")).not.toBeInTheDocument();
  });
});

describe("preparing files", () => {
  const blank = makeFile("logo.png", { public_label: "", production_area_code: null });

  it("saves a file by itself when it is complete, not before", async () => {
    await setup({ files: [blank], order: { order_production_assignments: [] } });
    await ready(() => field("Nombre", "logo.png"));
    expect(screen.getByText("Falta nombre, área y responsable")).toBeInTheDocument();
    // The card says which file it is, and its preview opens it.
    expect(screen.getByRole("listitem")).toHaveTextContent("logo.pngPNG");
    expect(screen.getByRole("button", { name: "Ver logo.png" })).toBeInTheDocument();
    choose("Nombre", "logo.png", "Logo");
    fireEvent.blur(field("Nombre", "logo.png"));
    press("Área de producción", "logo.png", "Gran formato");
    expect(service.configureDesignFile).not.toHaveBeenCalled();
    choose("Responsable", "logo.png", "luis");
    await waitFor(() => expect(service.configureDesignFile).toHaveBeenCalledExactlyOnceWith(
      ORDER_ID, expect.objectContaining({ id: "pf-logo.png", url: blank.productionFile.url }), { name: "Logo", area: "digital", responsible: "luis", type: "" }
    ));
    await waitFor(() => expect(refresh).toHaveBeenCalledWith(ORDER_ID));
  });

  it("keeps what is half written if the person leaves the order", async () => {
    const view = await setup({ files: [blank] });
    await ready(() => field("Nombre", "logo.png"));
    choose("Nombre", "logo.png", "Logo nuevo");
    view.unmount();
    await setup({ files: [blank] });
    expect(field("Nombre", "logo.png")).toHaveValue("Logo nuevo");
  });

  it("chooses the only person of an area, and respects who already has it", async () => {
    await setup({ files: [blank] });
    await ready(() => field("Nombre", "logo.png"));
    press("Área de producción", "logo.png", "DTF textil");
    expect(screen.getByText("Pedro Solano")).toBeInTheDocument();
    expect(screen.queryByLabelText("Responsable de logo.png")).not.toBeInTheDocument();
    press("Área de producción", "logo.png", "Gran formato");
    expect(screen.getByText("Ana Gil")).toBeInTheDocument();
  });

  it("asks what a file of DTF is, and forgets it when the area changes", async () => {
    await setup({ files: [makeFile("logo.png", { public_label: "Logo", production_area_code: null })], order: { order_production_assignments: [] } });
    await ready(() => field("Nombre", "logo.png"));
    expect(screen.queryByLabelText("Tipo de logo.png")).not.toBeInTheDocument();
    press("Área de producción", "logo.png", "DTF textil");
    expect(screen.getByText("Falta tipo para guardarlo")).toBeInTheDocument();
    expect(service.configureDesignFile).not.toHaveBeenCalled();
    press("Área de producción", "logo.png", "Gran formato");
    press("Área de producción", "logo.png", "DTF textil");
    press("Tipo", "logo.png", "UV");
    await waitFor(() => expect(service.configureDesignFile).toHaveBeenCalledExactlyOnceWith(
      ORDER_ID, expect.objectContaining({ id: "pf-logo.png" }), { name: "Logo", area: "dtf", responsible: "pedro", type: "uv" }
    ));
  });

  describe("in an area with a leader", () => {
    const toDigital = async () => {
      await setup({ files: [blank], order: { order_production_assignments: [] } });
      await ready(() => field("Nombre", "logo.png"));
      press("Área de producción", "logo.png", "Gran formato");
    };
    const finish = () => {
      choose("Nombre", "logo.png", "Logo");
      fireEvent.blur(field("Nombre", "logo.png"));
    };
    const sentTo = (id) => waitFor(() => expect(service.configureDesignFile).toHaveBeenLastCalledWith(ORDER_ID, expect.anything(), expect.objectContaining({ responsible: id })));
    beforeEach(() => team.areas.mockResolvedValue(TEAM.areas.map((area) => (area.code === "digital" ? { ...area, leaderId: "luis" } : area))));

    it("sends it to them when nobody chooses", async () => {
      await toDigital();
      expect(field("Responsable", "logo.png")).toHaveDisplayValue("Luis Cruz (líder)");
      finish();
      await sentTo("luis");
    });

    it("sends it to another person when somebody chooses one", async () => {
      await toDigital();
      choose("Responsable", "logo.png", "ana");
      finish();
      await sentTo("ana");
    });

    it("does not offer to change the person of what is already in a printer", async () => {
      await setup({ files: [makeFile("banner.png", { printer_id: "e1" })] });
      await ready(() => field("Nombre", "banner.png"));
      expect(screen.queryByLabelText("Responsable de banner.png")).toBeNull();
      expect(screen.getByText("Ana Gil")).toBeInTheDocument();
    });
  });

  it("asks for another person when the one it had no longer works there", async () => {
    team.producers.mockResolvedValue(TEAM.producers.filter((person) => person.id !== "ana"));
    await setup();
    expect(await screen.findByText("Falta responsable")).toBeInTheDocument();
    expect(field("Responsable", "banner.png")).toBeEnabled();
    expect(within(field("Responsable", "banner.png")).queryByText("Ana Gil")).toBeNull();
  });

  it("keeps what was written when it could not be saved, and can undo it", async () => {
    service.configureDesignFile.mockRejectedValue({ message: "permission denied for table" });
    await setup();
    await ready(() => field("Nombre", "banner.png"));
    choose("Nombre", "banner.png", "Banner nuevo");
    fireEvent.keyDown(field("Nombre", "banner.png"), { key: "Enter" });
    expect(await screen.findByRole("alert")).not.toHaveTextContent("table");
    expect(field("Nombre", "banner.png")).toHaveValue("Banner nuevo");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(service.configureDesignFile).toHaveBeenCalledTimes(2));
    await screen.findByRole("alert");
    fromMenu("Deshacer lo escrito");
    expect(field("Nombre", "banner.png")).toHaveValue("Banner");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("puts the area of a ready file in the others with one button", async () => {
    await setup({ files: [makeFile("banner.png"), blank] });
    fireEvent.click(await screen.findByRole("button", { name: "Sí" }));
    await waitFor(() => expect(service.configureDesignFile).toHaveBeenCalledWith(
      ORDER_ID, expect.objectContaining({ id: "pf-logo.png" }), { name: "Logo", area: "digital", responsible: "ana", type: "" }
    ));
  });

  it("offers to try again when the areas could not be loaded", async () => {
    team.areas.mockRejectedValueOnce(new Error("sin red"));
    render(<Files order={makeDesignerOrder()} editable />);
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    await ready(() => field("Nombre", "banner.png"));
  });
});

describe("changing files", () => {
  it("answers Producción about a file that does not have to change", async () => {
    await setup({ files: [makeFile("banner.png", { problem: "La medida está mal" })] });
    expect(screen.getByRole("alert")).toHaveTextContent("Producción lo devolvió: La medida está mal");
    await ready(() => screen.getByRole("button", { name: "Responder" }));
    fireEvent.click(screen.getByRole("button", { name: "Responder" }));
    const inWindow = within(screen.getByRole("dialog"));
    fireEvent.change(inWindow.getByRole("textbox"), { target: { value: "Es 3 x 5, confirmado" } });
    fireEvent.click(inWindow.getByRole("button", { name: "Responder" }));
    await waitFor(() => expect(service.answerFileProblem).toHaveBeenCalledWith(expect.objectContaining({ problem: "La medida está mal" }), "Es 3 x 5, confirmado"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("shows what Producción uploaded to explain it, and not as one more file of the order", async () => {
    const photo = { id: "foto-1", provider: "r2", bucket: "order-docs", object_key: `orders/${ORDER_ID}/ref-images/foto.png`, original_filename: "foto.png", category: "reference", status: "uploaded", deleted_at: null };
    const order = makeDesignerOrder({}, [makeFile("banner.png", { problem: "Sale pixelado", problem_file_ids: ["foto-1"] })]);
    render(<Files order={{ ...order, order_files: [...order.order_files, { ...photo, order_id: ORDER_ID }] }} editable />);
    await ready(() => screen.getByRole("button", { name: "Ver foto.png" }));
    expect(within(screen.getByRole("alert")).getByRole("button", { name: "Ver foto.png" })).toBeInTheDocument();
    expect(document.querySelectorAll(".op-file")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Ver foto.png" }));
    expect(screen.getByText("Viendo foto.png en el centro")).toBeInTheDocument();
  });

  it("replaces a file with its same name, area and person", async () => {
    const view = await setup();
    await ready(() => field("Nombre", "banner.png"));
    fireEvent.change(view.container.querySelector('[aria-label="Reemplazar banner.png"]'), { target: { files: [pdf] } });
    await waitFor(() => expect(service.replaceDesignFile).toHaveBeenCalledWith(
      ORDER_ID, expect.objectContaining({ id: "pf-banner.png" }), "f1", { name: "Banner", area: "digital", responsible: "ana", type: "" }
    ));
  });

  it("keeps the original when the replacement fails", async () => {
    service.replaceDesignFile.mockRejectedValue(new Error("no"));
    const view = await setup();
    await ready(() => field("Nombre", "banner.png"));
    fireEvent.change(view.container.querySelector('[aria-label="Reemplazar banner.png"]'), { target: { files: [pdf] } });
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver banner.png" })).toBeInTheDocument();
    expect(service.removeDesignFile).not.toHaveBeenCalled();
  });

  it("asks before taking a file away", async () => {
    await setup();
    fromMenu("Quitar");
    expect(service.removeDesignFile).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Quitar archivo" }));
    await waitFor(() => expect(service.removeDesignFile).toHaveBeenCalledWith(ORDER_ID, expect.objectContaining({ name: "banner.png" })));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Quitar archivo" })).not.toBeInTheDocument());
  });

  it("explains a file that did not finish entering the order, and lets it be taken away", async () => {
    await setup({ files: [makeFile("a-medias.png", null)] });
    expect(await screen.findByRole("alert")).toHaveTextContent("Quítalo y súbelo otra vez");
    fromMenu("Quitar", "a-medias.png");
    fireEvent.click(screen.getByRole("button", { name: "Quitar archivo" }));
    await waitFor(() => expect(service.removeDesignFile).toHaveBeenCalledWith(ORDER_ID, expect.objectContaining({ productionFile: null, orderFile: expect.objectContaining({ id: "of-a-medias.png" }) })));
  });

  it("does not touch the files that Producción added", async () => {
    await setup({ files: [makeFile("taller.png", {}, { category: "production" })] });
    fireEvent.click(screen.getByRole("button", { name: "Más acciones de taller.png" }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Ver archivo"]);
  });

  it("opens a file in the centre", async () => {
    await setup();
    fireEvent.click(screen.getByRole("button", { name: "Ver banner.png" }));
    expect(screen.getByText("Viendo banner.png en el centro")).toBeInTheDocument();
  });
});
