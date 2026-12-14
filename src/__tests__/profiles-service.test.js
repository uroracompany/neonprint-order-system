import { beforeEach, describe, expect, it, vi } from "vitest";

// Registra cada llamada encadenada y resuelve como un builder de Supabase
// (thenable), para fijar exactamente que consulta construye cada funcion.
const { calls, from } = vi.hoisted(() => {
  const calls = [];
  const from = vi.fn((table) => {
    const chain = [{ method: "from", args: [table] }];
    const result = { data: [{ id: "u1", name: "Ana" }], error: null };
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
  getNotificationSoundPreference,
  getProfileById,
  getProfileName,
  listActiveProducers,
  listActiveProfilesByRoles,
  listActiveSemiAdmins,
  listActiveStaff,
  listProfileContacts,
  listProfileNames,
  listProfilesByRole,
} from "../services/profilesService";

const lastChain = () => calls[calls.length - 1].map(({ method, args }) => [method, ...args]);

describe("profilesService", () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it("getProfileName pide solo el nombre de un usuario con single()", async () => {
    const result = await getProfileName("u1");
    expect(lastChain()).toEqual([
      ["from", "profiles"],
      ["select", "name"],
      ["eq", "id", "u1"],
      ["single"],
    ]);
    expect(result).toEqual({ data: [{ id: "u1", name: "Ana" }], error: null });
  });

  it("listProfileNames pide id y nombre de varios usuarios", async () => {
    await listProfileNames(["u1", "u2"]);
    expect(lastChain()).toEqual([
      ["from", "profiles"],
      ["select", "id, name"],
      ["in", "id", ["u1", "u2"]],
    ]);
  });

  it("listProfileContacts agrega el correo para el respaldo de etiqueta", async () => {
    await listProfileContacts(["u1"]);
    expect(lastChain()).toEqual([
      ["from", "profiles"],
      ["select", "id, name, email"],
      ["in", "id", ["u1"]],
    ]);
  });

  it("getProfileById usa las columnas que le pasa el llamador y single()", async () => {
    await getProfileById("u1", "id, name, role");
    expect(lastChain()).toEqual([
      ["from", "profiles"],
      ["select", "id, name, role"],
      ["eq", "id", "u1"],
      ["single"],
    ]);
  });

  it("getNotificationSoundPreference usa maybeSingle() para tolerar perfiles ausentes", async () => {
    await getNotificationSoundPreference("u1");
    expect(lastChain()).toEqual([
      ["from", "profiles"],
      ["select", "notification_sound_enabled"],
      ["eq", "id", "u1"],
      ["maybeSingle"],
    ]);
  });

  it("listActiveStaff trae solo personal activo y no eliminado", async () => {
    await listActiveStaff();
    expect(lastChain()).toEqual([
      ["from", "profiles"],
      ["select", "id, name, email, role, employment_status, deleted_at"],
      ["eq", "employment_status", true],
      ["is", "deleted_at", null],
    ]);
  });

  it("listActiveProfilesByRoles filtra por roles ademas de activo y no eliminado", async () => {
    await listActiveProfilesByRoles(["digital_producer", "dtf_producer"]);
    expect(lastChain()).toEqual([
      ["from", "profiles"],
      ["select", "id,name,email,role,employment_status,deleted_at"],
      ["in", "role", ["digital_producer", "dtf_producer"]],
      ["eq", "employment_status", true],
      ["is", "deleted_at", null],
    ]);
  });

  it("listProfilesByRole devuelve un builder al que el llamador puede seguir encadenando", async () => {
    const query = listProfilesByRole("designer").or("employment_status.eq.true,employment_status.is.null").is("deleted_at", null);
    await query;
    expect(lastChain()).toEqual([
      ["from", "profiles"],
      ["select", "id, name, role"],
      ["eq", "role", "designer"],
      ["or", "employment_status.eq.true,employment_status.is.null"],
      ["is", "deleted_at", null],
    ]);
  });

  it("listActiveSemiAdmins filtra el rol semi_admin activo y no eliminado", async () => {
    await listActiveSemiAdmins();
    expect(lastChain()).toEqual([
      ["from", "profiles"],
      ["select", "id, name, role"],
      ["eq", "role", "semi_admin"],
      ["eq", "employment_status", true],
      ["is", "deleted_at", null],
    ]);
  });

  it("listActiveProducers acepta estado nulo, excluye eliminados y ordena por nombre", async () => {
    await listActiveProducers(["ploteo_producer"]);
    expect(lastChain()).toEqual([
      ["from", "profiles"],
      ["select", "id,name,email,role"],
      ["in", "role", ["ploteo_producer"]],
      ["or", "employment_status.eq.true,employment_status.is.null"],
      ["is", "deleted_at", null],
      ["order", "name"],
    ]);
  });
});
