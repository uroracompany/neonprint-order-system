import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Lobby from "../pages/lobby.jsx";

const auth = vi.hoisted(() => ({}));
vi.mock("../hooks/useAuth", () => ({ useAuth: () => auth }));
vi.mock("../../supabaseClient", () => ({ supabase: { auth: { mfa: {} }, from: vi.fn() } }));
vi.mock("../utils/authManager", () => ({
  isAuthSessionPersistenceEnabled: vi.fn(), setAuthSessionPersistence: vi.fn(), signOutAuth: vi.fn(),
}));

const show = (entry = "/") => render(
  <MemoryRouter initialEntries={[entry]}>
    <Routes>
      <Route path="/" element={<Lobby />} />
      <Route path="*" element={<div>Destino protegido</div>} />
    </Routes>
  </MemoryRouter>,
);

beforeEach(() => {
  Object.keys(auth).forEach((key) => delete auth[key]);
  Object.assign(auth, { user: { id: "user-1" }, profile: { role: "designer", employment_status: true }, initialLoading: false, authError: null });
});

describe("restauración de sesión en el acceso", () => {
  it.each(["designer", "billing", "quote", "delivery", "digital_producer"])("abre el módulo de %s con una sesión restaurada", async (role) => {
    auth.profile.role = role;
    show();
    expect(await screen.findByText("Destino protegido")).toBeInTheDocument();
  });

  it.each([
    ["sin sesión", { user: null }],
    ["carga inicial", { initialLoading: true }],
    ["perfil pendiente", { profile: undefined }],
    ["error de perfil", { authError: { code: "PROFILE_UNAVAILABLE" } }],
    ["cuenta inactiva", { profile: { role: "designer", employment_status: false } }],
    ["cuenta eliminada", { profile: { role: "designer", deleted_at: "2026-01-01" } }],
    ["rol desconocido", { profile: { role: "unknown" } }],
    ["MFA pendiente", { profile: { role: "admin" }, mfaLevel: undefined, hasVerifiedMfaFactor: undefined }],
    ["MFA requerido", { profile: { role: "admin" }, mfaLevel: "aal1", hasVerifiedMfaFactor: true }],
  ])("mantiene el formulario con %s", (_label, state) => {
    Object.assign(auth, state);
    show();
    expect(screen.getByRole("button", { name: /acceder al sistema/i })).toBeInTheDocument();
    expect(screen.queryByText("Destino protegido")).not.toBeInTheDocument();
  });

  it.each([
    { mfaLevel: "aal2", hasVerifiedMfaFactor: true },
    { mfaLevel: "aal1", hasVerifiedMfaFactor: false },
  ])("restaura el acceso de administración con MFA resuelto", async (mfa) => {
    Object.assign(auth, { profile: { role: "admin" }, ...mfa });
    show();
    expect(await screen.findByText("Destino protegido")).toBeInTheDocument();
  });

  it("conserva el aviso de una ruta protegida sin volver a redirigir", async () => {
    show({ pathname: "/", state: { loginNotice: "FORBIDDEN" } });
    expect(await screen.findByRole("alert")).toHaveTextContent(/no tiene permisos/i);
    expect(screen.queryByText("Destino protegido")).not.toBeInTheDocument();
  });
});
