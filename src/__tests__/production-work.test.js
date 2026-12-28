import { describe, expect, it } from "vitest";
import { DTF, DTF_PRINTERS, NOW, PRINTERS, ROOM, makeWorkFile, makeWorkOrder } from "../test-utils/production-work";
import { STEP, countOpenWork, describeQueue, describeWorkPlace, getAreaPrinters, getDownloadName, getFileStep, getMachineWork, getPrinterOptions, getPrinterQueues, getProductionWork, groupPrinterWork, isTypeMissing, matchesWork } from "../utils/productionWork";

const workOf = (orders, options = {}) => getProductionWork(orders, { area: DTF, now: NOW, ...options });
const plot = (id, row = {}) => makeWorkFile(id, { production_area_code: "ploteo", print_type: "estandar", ...row });

describe("step of a file", () => {
  it("is in the machine only once somebody started it", () => {
    expect(getFileStep(makeWorkFile("a"))).toBe(STEP.TODO);
    expect(getFileStep(makeWorkFile("a", { machine_started_at: "2026-12-26T13:00:00Z" }))).toBe(STEP.MACHINE);
    expect(getFileStep(makeWorkFile("a", { status: "in_termination" }))).toBe(STEP.FINISH);
    expect(getFileStep(makeWorkFile("a", { status: "completed" }))).toBe(STEP.DONE);
  });

  it("waits for the leader while it has no printer in use", () => {
    expect(getFileStep(plot("a"), { leaderId: "yo" })).toBe(STEP.SHARE);
    expect(getFileStep(plot("a", { assigned_to: null }), { leaderId: "yo" })).toBe(STEP.SHARE);
    expect(getFileStep(plot("a", { printer_id: "e1" }), { leaderId: "yo" })).toBe(STEP.TODO);
    const [item] = workOf([makeWorkOrder({}, [plot("a", { printer_id: "apagada" })])], { area: ROOM });
    expect(item).toMatchObject({ step: STEP.SHARE, printer: null });
  });

  it("does not wait for the leader when it was given to another person", () => {
    const [item] = workOf([makeWorkOrder({}, [plot("a", { assigned_to: "luis" })])], { area: ROOM, people: { luis: "Luis Cruz" } });
    expect(item).toMatchObject({ step: STEP.TODO, by: "Luis" });
  });
});

describe("work of an area", () => {
  it("puts 911 first, then what is delivered first", () => {
    const work = workOf([
      makeWorkOrder({ id: "1", delivery_date: null }, [makeWorkFile("sin fecha")]),
      makeWorkOrder({ id: "2", delivery_date: "2026-12-30" }, [makeWorkFile("después")]),
      makeWorkOrder({ id: "3", delivery_date: "2026-12-26" }, [makeWorkFile("hoy")]),
      makeWorkOrder({ id: "4", delivery_date: "2026-12-31", order_type: "orden 911" }, [makeWorkFile("urgente")]),
    ]);
    expect(work.map((item) => item.name)).toEqual(["urgente", "hoy", "después", "sin fecha"]);
    expect(work.map((item) => item.isToday)).toEqual([false, true, false, false]);
  });

  it("puts express after 911, and what is stopped after what can be done", () => {
    const work = workOf([
      makeWorkOrder({ id: "1", delivery_date: "2026-12-26" }, [makeWorkFile("hoy"), makeWorkFile("parado", { stop_reason: "Falta material" })]),
      makeWorkOrder({ id: "2", delivery_date: "2026-12-30", express: [{ name: "Logo" }] }, [makeWorkFile("express")]),
      makeWorkOrder({ id: "3", delivery_date: "2026-12-31", order_type: "orden 911" }, [makeWorkFile("urgente"), makeWorkFile("con problema", { problem: "No abre" })]),
    ]);
    expect(work.map((item) => item.name)).toEqual(["urgente", "express", "hoy", "parado", "con problema"]);
  });

  it("only has the files of the area, and says which one of the order each is", () => {
    const work = workOf([makeWorkOrder({}, [
      makeWorkFile("b", { created_at: "2026-12-26T12:00:02Z" }), plot("otro"),
      makeWorkFile("a", { created_at: "2026-12-26T12:00:01Z" }), makeWorkFile("ref", { design_asset_role: "reference" }),
    ])]);
    expect(work.map((item) => [item.name, item.place])).toEqual([["a", "1 de 2"], ["b", "2 de 2"]]);
  });

  it("is new in green until it starts, unless Entrega returned it", () => {
    const newOrders = new Map([["7f3a2c1b-0000-4000-8000-000000000001", "2026-12-26T15:00:00Z"]]);
    const order = makeWorkOrder({}, [makeWorkFile("a"), makeWorkFile("b", { machine_started_at: "2026-12-26T15:10:00Z" }), makeWorkFile("c")]);
    const returns = { [order.id]: { returned_files: [{ production_file_id: "c", reason: "Salió borroso" }] } };
    const byName = Object.fromEntries(workOf([order], { newOrders, returns }).map((item) => [item.name, item]));
    expect(byName.a.isNew).toBe(true);
    expect(byName.b.isNew).toBe(false);
    expect(byName.c).toMatchObject({ isNew: false, returned: "Salió borroso" });
  });

  it("names who does it only in a room, where everybody sees everything", () => {
    const row = { assigned_to: "yadier", printer_id: "e1", machine_started_at: "2026-12-26T13:00:00Z" };
    const people = { yadier: "Yadier Soto" };
    expect(workOf([makeWorkOrder({}, [plot("a", row)])], { area: ROOM, people })[0].by).toBe("Yadier");
    expect(workOf([makeWorkOrder({}, [makeWorkFile("a", row)])], { people })[0].by).toBe("");
  });

  it("knows the machine of each file: its printer in a room, and the one of its type where nobody shares", () => {
    const work = workOf([makeWorkOrder({}, [plot("a", { printer_id: "e1" }), plot("b", { printer_id: "e1", status: "in_termination" }), plot("c", { printer_id: "e2" }), plot("d", { printer_id: "e1" }), plot("e", { assigned_to: "luis" })])], { area: ROOM });
    const names = (id) => getMachineWork(work, work.find((item) => item.id === id)).map((item) => item.id);
    expect(names("a")).toEqual(["d"]);
    expect(names("e")).toEqual([]);
    expect(workOf([makeWorkOrder({}, [makeWorkFile("a")])])[0].machine).toEqual({ id: "textil", name: "DTF Textil" });
  });

  it("does not suggest a printer with something stopped", () => {
    const work = workOf([makeWorkOrder({}, [plot("a", { printer_id: "e1", stop_reason: "Máquina dañada" }), plot("b", { printer_id: "e2" })])], { area: ROOM });
    const options = getPrinterOptions(getPrinterQueues(work, PRINTERS), "estandar");
    expect(options.map((option) => option.isBest)).toEqual([false, true]);
    expect(describeQueue(options[0])).toBe("1 parado");
  });

  it("knows when the type is missing, only where there are types", () => {
    const [dtf] = workOf([makeWorkOrder({}, [makeWorkFile("a", { print_type: null })])]);
    expect(isTypeMissing(dtf)).toBe(true);
    const [digital] = workOf([makeWorkOrder({}, [makeWorkFile("a", { production_area_code: "digital", print_type: null })])], { area: { ...DTF, code: "digital" } });
    expect(isTypeMissing(digital)).toBe(false);
  });

  it("finds it by client, number, phone or file, without accents", () => {
    const [item] = workOf([makeWorkOrder({ client_name: "Café Peña" }, [makeWorkFile("Números")])]);
    ["cafe pena", "7f3a2c1b", "8095550142", "809-555-0142", "NUMEROS", "cafe numeros"].forEach((text) => expect(matchesWork(item, text)).toBe(true));
    expect(matchesWork(item, "cafe logo")).toBe(false);
  });

  it("finds the phone that was saved with hyphens as it is dialed", () => {
    const [item] = workOf([makeWorkOrder({ client_contact: "809-555-0142" }, [makeWorkFile("Logo")])]);
    expect(matchesWork(item, "8095550142")).toBe(true);
  });

  it("names a download with its order, its client and its work", () => {
    const nameOf = (name, filename) => getDownloadName({ order: { code: "#106B1F9B", client: "Colmado La Esquina" }, name, file: { filename } });
    expect(nameOf("Banner 3x2", "final_v3.JPG")).toBe("106B1F9B Colmado La Esquina - Banner 3x2.JPG");
    expect(nameOf("Banner 3/2.jpg", "a.jpg")).toBe("106B1F9B Colmado La Esquina - Banner 3 2.jpg");
    expect(nameOf("Logo", "sin extension")).toBe("106B1F9B Colmado La Esquina - Logo");
  });
});

describe("printers of an area", () => {
  it("are only its own, in the order of its types", () => {
    const all = [...DTF_PRINTERS, ...PRINTERS];
    expect(getAreaPrinters(all, "dtf").map(({ id }) => id)).toEqual(["t1", "u1", "s1"]);
    expect(getAreaPrinters(all, "ploteo").map(({ id }) => id)).toEqual(["e1", "e2", "r1"]);
    expect(getAreaPrinters(all, "digital")).toEqual([]);
  });

  it("without a leader have the work of their type, unless two of them make it", () => {
    const files = [{ print_type: "uv" }, { print_type: "uv" }, { print_type: null }, { print_type: "estandar" }, { print_type: "estandar", printer_id: "e2" }];
    const groups = groupPrinterWork(files, [...DTF_PRINTERS, ...PRINTERS]);
    expect(Object.fromEntries(Object.entries(groups).map(([id, own]) => [id, own.length]))).toEqual({ s1: 0, t1: 0, u1: 2, e1: 0, e2: 1, r1: 0, none: 2 });
  });
});

describe("printers of a room", () => {
  const work = workOf([makeWorkOrder({}, [
    plot("a", { printer_id: "e1" }), plot("b", { printer_id: "e1", machine_started_at: "2026-12-26T13:00:00Z" }),
    plot("c", { printer_id: "e2", status: "in_termination" }), plot("d"),
  ])], { area: ROOM });
  const queues = getPrinterQueues(work, PRINTERS);

  it("says what each one makes and what waits", () => {
    expect(queues.map((queue) => [queue.printer.id, queue.machine.length, queue.waiting.length])).toEqual([["e1", 1, 1], ["e2", 0, 0], ["r1", 0, 0]]);
    expect(countOpenWork(work)).toBe(3);
  });

  it("offers the ones of the type, and suggests the one with less to do", () => {
    expect(getPrinterOptions(queues, "estandar").map((option) => [option.printer.id, option.isBest])).toEqual([["e1", false], ["e2", true]]);
    const free = getPrinterQueues([], PRINTERS);
    // With the same work in all of them there is nothing to suggest.
    expect(getPrinterOptions(free, "estandar").some((option) => option.isBest)).toBe(false);
    expect(getPrinterOptions(queues, "roland").map((option) => option.isBest)).toEqual([false]);
    expect(getPrinterOptions(queues, undefined).map((option) => option.isBest)).toEqual([false, false, false]);
  });
});

it("names the area with its type, without repeating it", () => {
  expect(describeWorkPlace({ production_area_code: "dtf", print_type: "uv" })).toBe("DTF UV");
  expect(describeWorkPlace({ production_area_code: "ploteo", print_type: "roland" })).toBe("Ploteo Roland");
  expect(describeWorkPlace({ production_area_code: "digital" })).toBe("Digital");
});
