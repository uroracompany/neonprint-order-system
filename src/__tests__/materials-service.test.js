import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Registra cada llamada encadenada y resuelve como un builder de Supabase
// (thenable), para fijar exactamente que consulta construye cada funcion.
const { calls, from } = vi.hoisted(() => {
  const calls = [];
  const from = vi.fn((table) => {
    const chain = [{ method: "from", args: [table] }];
    const result = { data: [{ name: "Vinil" }], error: null };
    const builder = new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === "then") {
            return (resolve) => {
              calls.push(chain.slice());
              return Promise.resolve(result).then(resolve);
            };
          }
          return (...args) => {
            chain.push({ method: String(prop), args });
            return builder;
          };
        },
      },
    );
    return builder;
  });
  return { calls, from };
});

vi.mock("../../supabaseClient", () => ({ supabase: { from } }));

import {
  createMaterial,
  deleteMaterial,
  listMaterialCatalog,
  listMaterialNames,
  listMaterialsForAdmin,
  updateMaterial,
} from "../services/materialsService";

const lastChain = () => calls[calls.length - 1].map(({ method, args }) => [method, ...args]);

describe("materialsService", () => {
  beforeEach(() => {
    calls.length = 0;
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("listMaterialNames pide solo el nombre, ordenado", async () => {
    const result = await listMaterialNames();
    expect(lastChain()).toEqual([
      ["from", "materials"],
      ["select", "name"],
      ["order", "name"],
    ]);
    expect(result).toEqual({ data: [{ name: "Vinil" }], error: null });
  });

  it("listMaterialCatalog excluye materiales sin area de produccion", async () => {
    await listMaterialCatalog();
    expect(lastChain()).toEqual([
      ["from", "materials"],
      ["select", "name,production_area_code"],
      ["not", "production_area_code", "is", null],
      ["order", "name"],
    ]);
  });

  it("listMaterialsForAdmin trae las columnas de administracion en orden ascendente", async () => {
    await listMaterialsForAdmin();
    expect(lastChain()).toEqual([
      ["from", "materials"],
      ["select", "id,name,production_area_code,created_at,updated_at"],
      ["order", "name", { ascending: true }],
    ]);
  });

  it("createMaterial inserta solo name y production_area_code", async () => {
    await createMaterial({ name: "Lona", production_area_code: "ploteo", extra: "ignorado" });
    expect(lastChain()).toEqual([
      ["from", "materials"],
      ["insert", { name: "Lona", production_area_code: "ploteo" }],
    ]);
  });

  it("updateMaterial actualiza por id y sella updated_at", async () => {
    await updateMaterial("mat-1", { name: "Lona 13oz", production_area_code: "digital" });
    expect(lastChain()).toEqual([
      ["from", "materials"],
      [
        "update",
        { name: "Lona 13oz", production_area_code: "digital", updated_at: "2026-12-13T12:00:00.000Z" },
      ],
      ["eq", "id", "mat-1"],
    ]);
  });

  it("deleteMaterial borra por id", async () => {
    await deleteMaterial("mat-1");
    expect(lastChain()).toEqual([
      ["from", "materials"],
      ["delete"],
      ["eq", "id", "mat-1"],
    ]);
  });
});
