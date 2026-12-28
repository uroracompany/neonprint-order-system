import { describe, expect, it } from "vitest";
import { getAdminPart, getAdminTabFromSearch, getAdminTabSearch } from "../utils/adminTabRoute";

describe("admin tab route", () => {
  it("restaura una sección válida desde la URL", () => {
    expect(getAdminTabFromSearch("?tab=users")).toBe("users");
    expect(getAdminPart(getAdminTabFromSearch("?tab=productivity")).id).toBe("team");
    expect(getAdminTabFromSearch("?tab=unknown")).toBe("overview");
    expect(getAdminTabFromSearch("?tab=profile")).toBe("overview");
  });

  it("mantiene los enlaces viejos: KPI se unió a Inicio y Notificaciones pasó a la campana", () => {
    expect(getAdminTabFromSearch("?tab=kpi")).toBe("overview");
    expect(getAdminTabFromSearch("?tab=notifications")).toBe("overview");
  });

  it("actualiza la sección sin eliminar otros parámetros de la URL", () => {
    expect(getAdminTabSearch("?source=notification", "credits")).toBe("?source=notification&tab=credits");
    expect(getAdminTabSearch("?source=notification&tab=users", "overview")).toBe("?source=notification");
    expect(getAdminTabSearch("?tab=invoices&invoice=f1", "credits")).toBe("?tab=credits");
    expect(getAdminTabSearch("?invoice=f1", "invoices")).toBe("?invoice=f1&tab=invoices");
    expect(getAdminTabSearch("?source=notification&tab=users", "profile")).toBe("?source=notification");
  });
});
