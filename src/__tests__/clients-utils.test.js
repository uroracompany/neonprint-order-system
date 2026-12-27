import { describe, expect, it } from "vitest";
import {
  NO_CLIENT_FILTER_VALUE,
  buildClientPayload,
  clientMatchesQuery,
  filterClientsByQuery,
  formatClientPhoneForStorage,
  getSelectedClientOrderFields,
  formatPhoneForDisplay,
  normalizeClientPhone,
  orderMatchesClientFilter,
  validateClientForm,
} from "../utils/clients";

describe("client utilities", () => {
  const client = {
    id: "client-1",
    name: "Imprenta Ámbar",
    phone: "809-555-1234",
  };

  it("normaliza teléfonos dominicanos con prefijo 1", () => {
    expect(normalizeClientPhone("+1 (809) 555-1234")).toBe("8095551234");
  });

  it("busca clientes por nombre sin depender de acentos", () => {
    expect(clientMatchesQuery(client, "ambar")).toBe(true);
  });

  it("busca clientes por teléfono usando solo dígitos", () => {
    expect(clientMatchesQuery(client, "5551234")).toBe(true);
  });

  it("un número dentro del nombre no busca en los teléfonos", () => {
    const farmacia = { id: "client-2", name: "Farmacia 4", phone: "829-000-0000" };
    expect(filterClientsByQuery([client, farmacia], "Farmacia 4", 1)).toEqual([farmacia]);
    expect(filterClientsByQuery([client, farmacia], "809 555")).toEqual([client]);
  });

  it("filtra órdenes por cliente registrado", () => {
    expect(orderMatchesClientFilter({ client_id: "client-1" }, "client-1")).toBe(true);
    expect(orderMatchesClientFilter({ client_id: "client-2" }, "client-1")).toBe(false);
  });

  it("filtra órdenes sin cliente registrado", () => {
    expect(orderMatchesClientFilter({ client_id: null }, NO_CLIENT_FILTER_VALUE)).toBe(true);
    expect(orderMatchesClientFilter({ client_id: "client-1" }, NO_CLIENT_FILTER_VALUE)).toBe(false);
  });

  it("mapea un cliente seleccionado a campos de orden", () => {
    expect(getSelectedClientOrderFields(client, "client_contact")).toEqual({
      client_id: "client-1",
      client_name: "Imprenta Ámbar",
      client_contact: "809-555-1234",
    });
  });

  it("limpia solo client_id cuando se quita el cliente seleccionado", () => {
    expect(getSelectedClientOrderFields(null, "client_contact")).toEqual({
      client_id: null,
    });
  });

  it("conserva los códigos de país al preparar teléfonos para guardar", () => {
    expect(formatClientPhoneForStorage(" +44 20 7946 0958 ")).toBe("+44 20 7946 0958");
  });

  it("construye payload de cliente limpio y valida campos requeridos", () => {
    const { payload, errors } = validateClientForm({
      name: "  Cliente Nuevo  ",
      phone: "+44 20 7946 0958",
      email: " cliente@example.com ",
      address: "  Santo Domingo  ",
      notes: "  VIP  ",
    });

    expect(errors).toEqual({});
    expect(payload).toEqual({
      name: "Cliente Nuevo",
      phone: "+44 20 7946 0958",
      email: "cliente@example.com",
      address: "Santo Domingo",
      notes: "VIP",
    });
  });

  it("reporta errores de cliente sin depender de campos visuales", () => {
    const { errors } = validateClientForm({
      name: "A",
      phone: "12",
      email: "correo-invalido",
    });

    expect(errors).toEqual({
      name: "El nombre debe tener al menos 2 caracteres.",
      phone: "El teléfono debe tener al menos 3 dígitos.",
      email: "Escribe un correo válido.",
    });
  });

  it("no acepta letras en el teléfono, salvo una extensión", () => {
    const errorOf = (phone) => validateClientForm({ name: "Cliente", phone }).errors.phone;
    expect(errorOf("abc/809")).toBe("El teléfono lleva solo números.");
    expect(errorOf("(809) 555-0142 ext. 5")).toBeUndefined();
  });

  it("incluye created_by solo cuando el flujo lo solicita", () => {
    expect(buildClientPayload({ name: "Cliente", phone: "+52 55 1234 5678" }, {
      includeCreatedBy: true,
      userId: "user-1",
    })).toMatchObject({
      created_by: "user-1",
      phone: "+52 55 1234 5678",
    });
  });
});

describe("phones as they are shown", () => {
  it.each([
    ["8095550112", "809-555-0112"],
    ["(829) 555 0170", "829-555-0170"],
    ["+1 849 555 0144", "849-555-0144"],
    ["+34 612 345 678", "+34 612 345 678"],
    [" 555-0112 ", "555-0112"],
    [null, ""],
  ])("shows %s as %s", (written, shown) => {
    expect(formatPhoneForDisplay(written)).toBe(shown);
  });
});
