import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const authMock = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  mfa: {
    getAuthenticatorAssuranceLevel: vi.fn(),
    listFactors: vi.fn(),
    enroll: vi.fn(),
    challengeAndVerify: vi.fn(),
  },
}));

const fromMock = vi.hoisted(() => vi.fn());
const signOutAuthMock = vi.hoisted(() => vi.fn(async () => undefined));
const setAuthSessionPersistenceMock = vi.hoisted(() => vi.fn());
const isAuthSessionPersistenceEnabledMock = vi.hoisted(() => vi.fn(() => false));
const authContextMock = vi.hoisted(() => ({ user: null, profile: undefined }));

vi.mock("../../supabaseClient", () => ({
  supabase: {
    auth: authMock,
    from: fromMock,
  },
}));

vi.mock("../utils/authManager", () => ({
  isAuthSessionPersistenceEnabled: isAuthSessionPersistenceEnabledMock,
  setAuthSessionPersistence: setAuthSessionPersistenceMock,
  signOutAuth: signOutAuthMock,
}));

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => authContextMock,
}));

const mockProfile = (profile = { role: "delivery", employment_status: true }) => {
  fromMock.mockReturnValue({
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        single: vi.fn(async () => ({ data: profile, error: null })),
      })),
    })),
  });
};

const renderLobby = () => render(
  <MemoryRouter>
    <Lobby />
  </MemoryRouter>
);

let Lobby;

afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(async () => {
  vi.clearAllMocks();
  authContextMock.user = null;
  authContextMock.profile = undefined;
  isAuthSessionPersistenceEnabledMock.mockReturnValue(false);
  mockProfile();
  authMock.signInWithPassword.mockResolvedValue({
    data: { user: { id: "delivery-user" } },
    error: null,
  });
  authMock.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });
  authMock.mfa.getAuthenticatorAssuranceLevel.mockResolvedValue({
    data: { currentLevel: "aal1" },
    error: null,
  });
  authMock.mfa.listFactors.mockResolvedValue({ data: { totp: [] }, error: null });
  authMock.mfa.challengeAndVerify.mockResolvedValue({ data: {}, error: null });
  ({ default: Lobby } = await import("../pages/lobby.jsx"));
});

describe("secure login", () => {
  it("starts every login entry empty and disables browser credential autofill", () => {
    renderLobby();

    const email = screen.getByLabelText("Correo electrónico");
    const password = screen.getByLabelText("Contraseña");
    const form = screen.getByRole("button", { name: /acceder al sistema/i }).closest("form");

    expect(email).toHaveValue("");
    expect(password).toHaveValue("");
    expect(form).toHaveAttribute("autocomplete", "off");
    expect(email).toHaveAttribute("autocomplete", "off");
    expect(password).toHaveAttribute("autocomplete", "new-password");
    expect(email).toHaveAttribute("name", "np-login-identifier");
    expect(password).toHaveAttribute("name", "np-login-secret");
    expect(email).toHaveAttribute("readonly");
    expect(password).toHaveAttribute("readonly");
  });

  it("clears a native autofill value when the user starts interacting", async () => {
    const user = userEvent.setup();
    renderLobby();

    const email = screen.getByLabelText("Correo electrónico");
    const password = screen.getByLabelText("Contraseña");
    email.value = "otro-usuario@empresa.com";
    password.value = "credencial-ajena";

    fireEvent.focus(email);
    fireEvent.focus(password);

    expect(email).toHaveValue("");
    expect(password).toHaveValue("");

    await user.type(email, "propio@empresa.com");
    await user.type(password, "MiClaveSegura");
    expect(email).toHaveValue("propio@empresa.com");
    expect(password).toHaveValue("MiClaveSegura");
  });

  it("keeps fields empty after the Login component is re-entered", () => {
    const view = renderLobby();
    const email = screen.getByLabelText("Correo electrónico");
    const password = screen.getByLabelText("Contraseña");
    email.value = "previous@example.com";
    password.value = "previous-password";

    view.unmount();
    renderLobby();

    expect(screen.getByLabelText("Correo electrónico")).toHaveValue("");
    expect(screen.getByLabelText("Contraseña")).toHaveValue("");
  });

  it("shows and hides the password on request and never offers to remember the session", async () => {
    const user = userEvent.setup();
    renderLobby();
    const password = screen.getByLabelText("Contraseña");
    expect(password).toHaveAttribute("type", "password");

    await user.click(screen.getByRole("button", { name: "Mostrar contraseña" }));
    expect(password).toHaveAttribute("type", "text");
    await user.click(screen.getByRole("button", { name: "Ocultar contraseña" }));
    expect(password).toHaveAttribute("type", "password");
    expect(screen.queryByLabelText(/recordar/i)).not.toBeInTheDocument();
  });

  it("explains who resets a forgotten password without calling the auth service", async () => {
    const user = userEvent.setup();
    renderLobby();

    await user.click(screen.getByRole("button", { name: /olvidaste tu contraseña/i }));
    expect(screen.getByText(/pídele a administración/i)).toBeInTheDocument();
    expect(authMock.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it("asks for both fields before contacting the auth service", async () => {
    const user = userEvent.setup();
    renderLobby();

    await user.click(screen.getByRole("button", { name: /acceder al sistema/i }));
    expect(screen.getByRole("alert")).toHaveTextContent("Escribe tu correo y tu contraseña.");
    expect(authMock.signInWithPassword).not.toHaveBeenCalled();
  });

  it("sends the password exactly as typed and normalizes only the email", async () => {
    const user = userEvent.setup();
    renderLobby();

    await user.type(screen.getByLabelText("Correo electrónico"), " Delivery@Example.com ");
    await user.type(screen.getByLabelText("Contraseña"), " SecurePass123 ");
    await user.click(screen.getByRole("button", { name: /acceder al sistema/i }));

    await waitFor(() => {
      expect(authMock.signInWithPassword).toHaveBeenCalledWith({
        email: "Delivery@Example.com",
        password: " SecurePass123 ",
        options: undefined,
      });
    });
    expect(setAuthSessionPersistenceMock).toHaveBeenCalledWith(false);
  });

  it("uses a generic error message for failed login attempts", async () => {
    isAuthSessionPersistenceEnabledMock.mockReturnValue(true);
    authMock.signInWithPassword.mockResolvedValue({
      data: null,
      error: { status: 404, message: "User not found" },
    });

    const user = userEvent.setup();
    renderLobby();

    await user.type(screen.getByLabelText("Correo electrónico"), "missing@example.com");
    await user.type(screen.getByLabelText("Contraseña"), "WrongPassword123");
    await user.click(screen.getByRole("button", { name: /acceder al sistema/i }));

    expect(await screen.findByText(/correo o contraseña incorrectos/i)).toBeInTheDocument();
    expect(screen.queryByText(/cuenta no encontrada|user not found/i)).not.toBeInTheDocument();
    expect(signOutAuthMock).not.toHaveBeenCalled();
    expect(setAuthSessionPersistenceMock).toHaveBeenNthCalledWith(2, true);
  });

  it("shows a clear connection message instead of calling a technical failure invalid credentials", async () => {
    authMock.signInWithPassword.mockRejectedValue(new Error("fetch failed"));

    const user = userEvent.setup();
    renderLobby();

    await user.type(screen.getByLabelText("Correo electrónico"), "delivery@example.com");
    await user.type(screen.getByLabelText("Contraseña"), "password");
    await user.click(screen.getByRole("button", { name: /acceder al sistema/i }));

    expect(await screen.findByText(/no pudimos conectarnos/i)).toBeInTheDocument();
    expect(screen.queryByText(/correo o contraseña incorrectos/i)).not.toBeInTheDocument();
  });

  it("cleans only the new local session when profile validation fails after login", async () => {
    isAuthSessionPersistenceEnabledMock.mockReturnValue(true);
    authMock.signInWithPassword.mockResolvedValue({
      data: { user: { id: "delivery-user" }, session: { access_token: "new-session-token" } },
      error: null,
    });
    fromMock.mockReturnValue({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          single: vi.fn(async () => ({ data: null, error: new Error("profile unavailable") })),
        })),
      })),
    });

    const user = userEvent.setup();
    renderLobby();
    await user.type(screen.getByLabelText("Correo electrónico"), "delivery@example.com");
    await user.type(screen.getByLabelText("Contraseña"), "SecurePass123");
    await user.click(screen.getByRole("button", { name: /acceder al sistema/i }));

    expect(await screen.findByText(/no pudimos validar tu perfil/i, {}, { timeout: 5_000 })).toBeInTheDocument();
    expect(signOutAuthMock).toHaveBeenCalledWith({ scope: "local" });
    expect(setAuthSessionPersistenceMock).toHaveBeenLastCalledWith(true);
  }, 10_000);

  it("restores prior persistence after rejecting an inactive account", async () => {
    isAuthSessionPersistenceEnabledMock.mockReturnValue(true);
    mockProfile({ role: "delivery", employment_status: false });
    authMock.signInWithPassword.mockResolvedValue({
      data: { user: { id: "inactive-user" }, session: { access_token: "candidate-token" } },
      error: null,
    });

    const user = userEvent.setup();
    renderLobby();
    await user.type(screen.getByLabelText("Correo electrónico"), "inactive@example.com");
    await user.type(screen.getByLabelText("Contraseña"), "SecurePass123");
    await user.click(screen.getByRole("button", { name: /acceder al sistema/i }));

    expect(await screen.findByText(/cuenta está desactivada/i)).toBeInTheDocument();
    expect(signOutAuthMock).toHaveBeenCalledWith({ scope: "local" });
    expect(setAuthSessionPersistenceMock).toHaveBeenLastCalledWith(true);
  });

  const reachCodeStep = async () => {
    isAuthSessionPersistenceEnabledMock.mockReturnValue(true);
    mockProfile({ role: "admin", employment_status: true });
    authMock.signInWithPassword.mockResolvedValue({
      data: { user: { id: "admin-user" }, session: { access_token: "candidate-token" } },
      error: null,
    });
    authMock.mfa.listFactors.mockResolvedValue({
      data: { totp: [{ id: "factor-1", status: "verified" }] },
      error: null,
    });

    const user = userEvent.setup();
    renderLobby();
    await user.type(screen.getByLabelText("Correo electrónico"), "admin@example.com");
    await user.type(screen.getByLabelText("Contraseña"), "SecurePass123");
    await user.click(screen.getByRole("button", { name: /acceder al sistema/i }));
    const code = await screen.findByLabelText("Código de verificación");
    return { user, code };
  };

  it("requires MFA verification for admin profiles", async () => {
    const { user, code } = await reachCodeStep();
    expect(code).toHaveFocus();
    expect(screen.queryByText(/acceso concedido/i)).not.toBeInTheDocument();
    expect(setAuthSessionPersistenceMock.mock.calls).toEqual([[false]]);

    await user.type(code, "123456");
    await user.click(screen.getByRole("button", { name: "Verificar código" }));

    expect(await screen.findByText(/acceso concedido/i)).toBeInTheDocument();
    expect(authMock.mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: "factor-1", code: "123456" });
    expect(setAuthSessionPersistenceMock.mock.calls).toEqual([[false], [true]]);
    expect(setAuthSessionPersistenceMock.mock.invocationCallOrder[1])
      .toBeGreaterThan(authMock.mfa.challengeAndVerify.mock.invocationCallOrder[0]);
  });

  it("does not send an incomplete MFA code", async () => {
    const { user, code } = await reachCodeStep();
    await user.type(code, "12a3");
    await user.click(screen.getByRole("button", { name: "Verificar código" }));

    expect(screen.getByRole("alert")).toHaveTextContent("El código tiene 6 dígitos.");
    expect(authMock.mfa.challengeAndVerify).not.toHaveBeenCalled();
  });

  it("keeps an admin out after a wrong MFA code and discards the session on cancel", async () => {
    authMock.mfa.challengeAndVerify.mockResolvedValue({ error: { status: 422, message: "Invalid TOTP code entered" } });
    const { user, code } = await reachCodeStep();
    await user.type(code, "123456");
    await user.click(screen.getByRole("button", { name: "Verificar código" }));

    expect(await screen.findByText(/ese código no es válido/i)).toBeInTheDocument();
    expect(setAuthSessionPersistenceMock.mock.calls).toEqual([[false]]);

    await user.click(screen.getByRole("button", { name: "Usar otra cuenta" }));
    expect(await screen.findByLabelText("Contraseña")).toHaveValue("");
    expect(signOutAuthMock).toHaveBeenCalledWith({ scope: "local" });
    expect(setAuthSessionPersistenceMock).toHaveBeenLastCalledWith(true);
  });

  it("promotes a normal session only after profile validation succeeds", async () => {
    authMock.signInWithPassword.mockResolvedValue({
      data: { user: { id: "delivery-user" }, session: { access_token: "candidate-token" } },
      error: null,
    });

    const user = userEvent.setup();
    renderLobby();
    await user.type(screen.getByLabelText("Correo electrónico"), "delivery@example.com");
    await user.type(screen.getByLabelText("Contraseña"), "SecurePass123");
    await user.click(screen.getByRole("button", { name: /acceder al sistema/i }));

    await waitFor(() => expect(screen.getByText(/acceso concedido/i)).toBeInTheDocument());
    expect(setAuthSessionPersistenceMock).toHaveBeenNthCalledWith(1, false);
    expect(setAuthSessionPersistenceMock).toHaveBeenLastCalledWith(true);
  });

  it("allows admin login when no verified MFA factor is enrolled", async () => {
    mockProfile({ role: "admin", employment_status: true });
    authMock.signInWithPassword.mockResolvedValue({
      data: { user: { id: "admin-user" } },
      error: null,
    });
    authMock.mfa.listFactors.mockResolvedValue({
      data: { totp: [] },
      error: null,
    });

    const user = userEvent.setup();
    renderLobby();

    await user.type(screen.getByRole("textbox", { name: /correo/i }), "admin@example.com");
    await user.type(screen.getByLabelText(/contrase/i), " SecurePass123 ");
    await user.click(screen.getByRole("button", { name: /acceder al sistema/i }));

    await waitFor(() => {
      expect(authMock.mfa.challengeAndVerify).not.toHaveBeenCalled();
      expect(screen.getByText(/acceso concedido/i)).toBeInTheDocument();
    });
  });
});
