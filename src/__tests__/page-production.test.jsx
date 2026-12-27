import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  service: Object.fromEntries(["startFile", "setFileStatus", "isLastFile", "setFileType", "assignPrinter", "listTeammates", "transferFile", "listOrderFilesOverview", "reportFileProblem"].map((name) => [name, vi.fn()])),
  role: "dtf_producer",
  list: {},
  news: new Map(),
  markSeen: vi.fn(),
  delivery: vi.fn(),
  download: vi.fn(),
}));
vi.mock("../../supabaseClient", () => ({ supabase: { supabaseUrl: "https://proyecto.example", rpc: async () => ({ data: [], error: null }) } }));
vi.mock("../services/productionService", () => mocks.service);
vi.mock("../services/profilesService", async (original) => ({ ...(await original()), listActiveProfilesByRoles: mocks.delivery, listProfilesByRole: mocks.delivery }));
vi.mock("../utils/fileAccess", async (original) => ({ ...(await original()), openOrderAssetUrl: mocks.download }));
vi.mock("../hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "yo" }, profile: { name: "Ana Cruz", role: mocks.role }, signOut: vi.fn() }) }));
vi.mock("../hooks/useProductionOrders", () => ({ useProductionOrders: () => mocks.list }));
vi.mock("../hooks/useProductionNews", () => ({ useProductionNews: () => ({ news: mocks.news, markSeen: mocks.markSeen }) }));
vi.mock("../hooks/useProductionThumbnails", () => ({ useProductionThumbnails: () => ({ get: () => null, add: () => {}, ready: false }) }));
vi.mock("../hooks/useNotifications", () => ({ default: () => ({ notifications: [], toasts: [], unreadCount: 0, refresh: vi.fn() }) }));
vi.mock("../hooks/useOrderEventReviews", () => ({ default: () => ({ pendingByOrder: {}, acknowledgeOrder: vi.fn(), acknowledgeError: "" }) }));
vi.mock("../hooks/useSecureFileUrl", () => ({ useSecureFileUrl: () => ({ url: "", loading: false, error: null }), prefetchSecureImage: vi.fn() }));
vi.mock("../components/NotificationCenter", () => ({ default: () => null }));
vi.mock("../components/ui/AssignModal", () => ({
  AssignModal: (props) => {
    mocks.deliver = props;
    return props.open ? <div role="dialog" aria-label="Enviar a Entrega"><button type="button" onClick={() => props.onConfirm("eladio")}>Enviar</button></div> : null;
  },
}));

import PageProduction from "../pages/page-production";
import { DTF, ORDER_ID, ROOM, makeWorkFile, makeWorkOrder } from "../test-utils/production-work";

const STARTED = { machine_started_at: "2026-12-26T13:00:00Z" };
const button = (name) => screen.getByRole("button", { name });
const press = (name) => act(async () => { fireEvent.click(button(name)); });
const lane = (name) => within(screen.getByRole("region", { name }));
const Address = () => <output>{useLocation().search}</output>;
const open = (path = "/production") => act(async () => { render(<MemoryRouter initialEntries={[path]}><PageProduction /><Address /></MemoryRouter>); });
const show = (area, ...orders) => Object.assign(mocks.list, { area, orders });
const plot = (id, row = {}) => makeWorkFile(id, { production_area_code: "ploteo", print_type: "estandar", ...row });

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  Object.values(mocks.service).forEach((step) => step.mockResolvedValue({ data: null, error: null }));
  mocks.service.isLastFile.mockResolvedValue({ data: false, error: null });
  mocks.markSeen.mockReturnValue("");
  Object.assign(mocks, { role: "dtf_producer", news: new Map() });
  mocks.list = {
    orders: [makeWorkOrder()], returns: {}, area: DTF, names: { carla: "Carla Ruiz", monica: "Mónica Pérez", yo: "Ana Cruz" }, revision: 1, loaded: true, loading: false, error: null,
    refresh: vi.fn(async () => true), patchFile: vi.fn(),
  };
});

describe("board of an area", () => {
  it("shows each file in its step, with one button", async () => {
    show(DTF, makeWorkOrder({}, [makeWorkFile("Logo"), makeWorkFile("Gorra", STARTED), makeWorkFile("Espalda", { status: "in_termination" })]));
    await open();
    expect(lane("Por hacer").getByRole("button", { name: "Empezar" })).toBeEnabled();
    expect(lane("En máquina").getByRole("button", { name: "Pasar a terminación" })).toBeEnabled();
    expect(lane("Terminación").getByRole("button", { name: "Marcar listo" })).toBeEnabled();
    expect(lane("Por hacer").getByText("DTF Textil")).toBeInTheDocument();
  });

  it("starts a file, says it is not new any more and can be undone", async () => {
    mocks.news = new Map([[ORDER_ID, "2026-12-26T15:00:00Z"]]);
    await open();
    await press("Empezar");
    expect(mocks.service.startFile).toHaveBeenCalledWith("Logo");
    expect(mocks.markSeen).toHaveBeenCalledWith(ORDER_ID);
    await press("Deshacer");
    expect(mocks.service.startFile).toHaveBeenLastCalledWith("Logo", false);
  });

  it("filters by type and keeps the count of each one", async () => {
    show(DTF, makeWorkOrder({}, [makeWorkFile("Logo"), makeWorkFile("Vaso", { print_type: "uv" })]));
    await open();
    const types = within(screen.getByRole("group", { name: "Tipo" }));
    fireEvent.click(types.getByRole("button", { name: /UV/ }));
    expect(screen.queryByText("Logo")).not.toBeInTheDocument();
    expect(screen.getByText("Vaso")).toBeInTheDocument();
    expect(types.getByRole("button", { name: /Todo/ })).toHaveTextContent("2");
    expect(types.getByRole("button", { name: /Stickers/ })).toHaveTextContent("0");
    // This computer opens with it the next time.
    expect(localStorage.getItem("neonprint:production-printer")).toBe("uv");
  });

  it("does not let a blocked order move", async () => {
    show(DTF, makeWorkOrder({ operational_status: "blocked" }));
    await open();
    expect(button("Empezar")).toBeDisabled();
    expect(screen.getByText("Bloqueada")).toBeInTheDocument();
  });

  it("lets the other files move while one is being saved", async () => {
    let answer;
    mocks.service.startFile.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    show(DTF, makeWorkOrder({}, [makeWorkFile("Logo"), makeWorkFile("Gorra", STARTED)]));
    await open();
    await press("Empezar");
    expect(button("Guardando…")).toBeDisabled();
    await press("Pasar a terminación");
    expect(mocks.service.setFileStatus).toHaveBeenCalledWith("Gorra", "in_termination");
    await act(async () => answer({ data: null, error: null }));
    expect(button("Empezar")).toBeEnabled();
  });

  it("names the file whose download failed, and lets the others be downloaded meanwhile", async () => {
    let fail;
    mocks.download.mockReturnValueOnce(new Promise((resolve, reject) => { fail = reject; }));
    show(DTF, makeWorkOrder({}, [makeWorkFile("Logo"), makeWorkFile("Gorra", STARTED)]));
    await open();
    const download = (where) => act(async () => { fireEvent.click(lane(where).getByRole("button", { name: /^Descargar/ })); });
    await download("Por hacer");
    expect(lane("Por hacer").getByText("Preparando…").closest("button")).toBeDisabled();
    await download("En máquina");
    expect(mocks.download).toHaveBeenCalledTimes(2);
    expect(mocks.download.mock.calls[1][0]).toMatchObject({ download: true, fileName: expect.stringMatching(/Liga Norte - Gorra/) });
    await act(async () => fail(new Error("Failed to fetch")));
    expect(screen.getByText(/^Logo\. /)).toBeInTheDocument();
  });

  it("explains it when somebody changed the file first", async () => {
    mocks.service.startFile.mockResolvedValue({ data: null, error: { message: "FILE_STALE" } });
    await open();
    await press("Empezar");
    expect(screen.getByText(/Alguien cambió .+ antes que tú/)).toBeInTheDocument();
    expect(mocks.list.refresh).toHaveBeenCalled();
  });
});

describe("a file with a problem", () => {
  it("goes back to Diseño with its reason, from its page", async () => {
    show(DTF, makeWorkOrder({}, [makeWorkFile("Logo", STARTED)]));
    await open(`/production?order=${ORDER_ID}`);
    await press("Tengo un problema");
    const inWindow = within(screen.getByRole("dialog"));
    expect(inWindow.getByRole("button", { name: "Devolver a Diseño" })).toBeDisabled();
    fireEvent.click(inWindow.getByRole("button", { name: "La medida está mal" }));
    await act(async () => { fireEvent.click(inWindow.getByRole("button", { name: "Devolver a Diseño" })); });
    expect(mocks.service.reportFileProblem).toHaveBeenCalledWith("Logo", "La medida está mal");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("waits last in Por hacer, and only whoever makes it takes the notice back", async () => {
    show(DTF, makeWorkOrder({ order_type: "orden 911" }, [makeWorkFile("Logo", { status: "pending", problem: "No abre" }), makeWorkFile("Gorra", { status: "pending" })]));
    await open();
    const cards = lane("Por hacer").getAllByRole("article");
    expect(cards.map((card) => card.dataset.itemId)).toEqual(["Gorra", "Logo"]);
    expect(within(cards[1]).getByText("Espera a Diseño")).toBeInTheDocument();
    expect(within(cards[1]).queryByRole("button", { name: "Empezar" })).not.toBeInTheDocument();
    await press("Ya se resolvió");
    expect(mocks.service.reportFileProblem).toHaveBeenCalledWith("Logo", null);
  });

  it("says what Diseño answered", async () => {
    show(DTF, makeWorkOrder({}, [makeWorkFile("Logo", { status: "pending", problem_answer: "Cambió el archivo" })]));
    await open();
    expect(lane("Por hacer").getByText("Diseño: Cambió el archivo")).toBeInTheDocument();
    expect(button("Empezar")).toBeEnabled();
  });
});

describe("last file of an order", () => {
  const finishing = (order) => makeWorkOrder(order, [makeWorkFile("Logo", { status: "in_termination" })]);

  it("finishes at once when there is more to do", async () => {
    show(DTF, finishing());
    await open();
    await press("Marcar listo");
    expect(mocks.service.setFileStatus).toHaveBeenCalledWith("Logo", "completed");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("asks who delivers it before saving anything", async () => {
    mocks.service.isLastFile.mockResolvedValue({ data: true, error: null });
    show(DTF, finishing());
    await open();
    await press("Marcar listo");
    expect(mocks.service.setFileStatus).not.toHaveBeenCalled();
    await press("Enviar");
    expect(mocks.service.setFileStatus).toHaveBeenCalledWith("Logo", "completed", "eladio");
  });

  it("goes back to who returned it", async () => {
    mocks.service.isLastFile.mockResolvedValue({ data: true, error: null });
    show(DTF, finishing());
    mocks.list.returns = { [ORDER_ID]: { returning_delivery_id: "noris", returned_files: [{ production_file_id: "Logo", reason: "Salió borroso" }] } };
    await open();
    expect(screen.getByText("Devuelta por Entrega")).toBeInTheDocument();
    await press("Marcar listo");
    expect(mocks.deliver.lockedDeliveryId).toBe("noris");
  });

  it("waits when it could not know if Entrega had returned it", async () => {
    mocks.service.isLastFile.mockResolvedValue({ data: true, error: null });
    show(DTF, finishing());
    mocks.list.returns = null;
    await open();
    await press("Marcar listo");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText(/No se pudo revisar si Entrega la había devuelto/)).toBeInTheDocument();
  });
});

describe("room with a leader", () => {
  beforeEach(() => { mocks.role = "ploteo_producer"; });

  it("opens the leader on what has to be shared, and sends it with one touch", async () => {
    show(ROOM, makeWorkOrder({}, [plot("Banner"), plot("Vinil", { printer_id: "e1" })]));
    await open();
    const choices = within(screen.getByRole("group", { name: "Enviar Banner a" }));
    expect(choices.getAllByRole("button").map((option) => option.textContent)).toEqual(["Impresora 11 en espera", "Impresora 2Libre"]);
    expect(choices.getByText("Sugerida: Impresora 2")).toBeInTheDocument();
    await act(async () => { fireEvent.click(choices.getByRole("button", { name: /Impresora 2/ })); });
    expect(mocks.service.assignPrinter).toHaveBeenCalledWith("Banner", "e2");
    await press("Cambiar de impresora: Vinil");
    expect(mocks.service.assignPrinter).toHaveBeenLastCalledWith("Vinil", null);
  });

  it("lets the leader correct the type", async () => {
    show(ROOM, makeWorkOrder({}, [plot("Banner", { print_type: null })]));
    await open();
    await act(async () => { fireEvent.click(within(screen.getByRole("group", { name: "Tipo de Banner" })).getByRole("button", { name: "Roland" })); });
    expect(mocks.service.setFileType).toHaveBeenCalledWith("Banner", "roland");
  });

  it("gives the rest of the room the queue of the printer of their computer", async () => {
    const order = makeWorkOrder({}, [
      plot("Banner", { assigned_to: "ramiro" }), plot("Vinil", { assigned_to: "ramiro", printer_id: "e1" }),
      plot("Camión", { assigned_to: "ramiro", printer_id: "r1", print_type: "roland" }), plot("Rótulo"),
    ]);
    show({ ...ROOM, leaderId: "ramiro" }, order);
    await open();
    expect(screen.queryByRole("button", { name: "Repartir" })).not.toBeInTheDocument();
    // What the leader has not shared yet is not for them.
    expect(screen.queryByText("Banner")).not.toBeInTheDocument();
    // What Diseño gave to them is theirs whatever printer they look at.
    expect(screen.getByText("Rótulo")).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("group", { name: "Impresora" })).getByRole("button", { name: /Roland/ }));
    expect(screen.queryByText("Vinil")).not.toBeInTheDocument();
    expect(screen.getByText("Camión")).toBeInTheDocument();
    expect(screen.getByText("Rótulo")).toBeInTheDocument();
    expect(localStorage.getItem("neonprint:production-printer")).toBe("r1");
  });
});

describe("page of a file", () => {
  it("opens from its address, with the step it is in and without prices", async () => {
    await open(`/production?order=${ORDER_ID}`);
    const summary = within(screen.getByRole("region", { name: "Siguiente paso" }));
    expect(summary.getByRole("heading", { name: "Por hacer" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Liga Norte" })).toBeInTheDocument();
    expect(screen.queryByText(/RD\$|Pagad|Balance/i)).not.toBeInTheDocument();
  });

  it("takes back a step that was pressed by mistake", async () => {
    show(DTF, makeWorkOrder({}, [makeWorkFile("Logo", STARTED)]));
    await open(`/production?order=${ORDER_ID}`);
    await press("Volver a Por hacer");
    expect(mocks.service.startFile).toHaveBeenCalledWith("Logo", false);
  });

  it("passes the file to a teammate", async () => {
    mocks.service.listTeammates.mockResolvedValue({ data: [{ id: "belkis", name: "Belkis Mora" }], error: null });
    await open(`/production?order=${ORDER_ID}`);
    await press("Transferir");
    await waitFor(() => expect(button("Pasar el archivo")).toBeEnabled());
    await press("Pasar el archivo");
    expect(mocks.service.transferFile).toHaveBeenCalledWith(expect.objectContaining({ id: "Logo" }), "belkis");
    expect(screen.queryByRole("region", { name: "Siguiente paso" })).not.toBeInTheDocument();
  });

  it("does not transfer by hand in a room, where the leader shares the work", async () => {
    mocks.role = "ploteo_producer";
    show(ROOM, makeWorkOrder({}, [plot("Banner", { printer_id: "e1" })]));
    await open(`/production?order=${ORDER_ID}`);
    expect(screen.queryByRole("button", { name: "Transferir" })).not.toBeInTheDocument();
  });
});
