import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const useAuthMock = vi.hoisted(() => vi.fn());

vi.mock("../hooks/useAuth", () => ({
  useAuth: useAuthMock,
}));

const LoginState = () => {
  const location = useLocation();
  return <div>{location.state?.loginNotice || "login"}</div>;
};

let ProtectedRoute;

beforeEach(async () => {
  vi.clearAllMocks();
  ({ default: ProtectedRoute } = await import("../ProtectedRoute.jsx"));
});

describe("ProtectedRoute while the server is slow", () => {
  const setup = (auth) => {
    useAuthMock.mockReturnValue({ loading: false, user: { id: "caja" }, profile: undefined, ...auth });
    return render(
      <MemoryRouter initialEntries={["/quote"]}>
        <Routes>
          <Route path="/" element={<LoginState />} />
          <Route path="/quote" element={<ProtectedRoute allowed={["quote"]}><div>Caja OK</div></ProtectedRoute>} />
        </Routes>
      </MemoryRouter>
    );
  };
  afterEach(() => vi.useRealTimers());

  it("says that it is slow when the profile takes long", () => {
    vi.useFakeTimers();
    setup();
    expect(screen.getByRole("status")).toHaveTextContent("Verificando sesión...");
    act(() => vi.advanceTimersByTime(8_000));
    expect(screen.getByRole("status")).toHaveTextContent("El sistema va lento. Tu sesión sigue abierta");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("keeps the person in, and tries again by itself or when they ask, when the profile could not be read", () => {
    vi.useFakeTimers();
    const retryProfile = vi.fn();
    const signOut = vi.fn();
    setup({ authError: { code: "PROFILE_UNAVAILABLE" }, retryProfile, signOut });
    expect(screen.queryByText("login")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Intentar ahora" }));
    expect(retryProfile).toHaveBeenCalledOnce();
    act(() => vi.advanceTimersByTime(10_000));
    expect(retryProfile).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "Salir" }));
    expect(signOut).toHaveBeenCalledOnce();
  });
});

describe("ProtectedRoute MFA enforcement", () => {
  it("blocks admin sessions that are not aal2", () => {
    useAuthMock.mockReturnValue({
      loading: false,
      user: { id: "admin-1" },
      profile: { role: "admin", employment_status: true },
      mfaLevel: "aal1",
      hasVerifiedMfaFactor: true,
    });

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route path="/" element={<LoginState />} />
          <Route
            path="/dashboard"
            element={<ProtectedRoute allowed={["admin"]}><div>Admin OK</div></ProtectedRoute>}
          />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("MFA_REQUIRED")).toBeInTheDocument();
  });

  it("does not label an unauthenticated session as a permission failure", () => {
    useAuthMock.mockReturnValue({
      loading: false,
      user: null,
      profile: null,
      authNotice: "SESSION_EXPIRED",
      mfaLevel: null,
      hasVerifiedMfaFactor: false,
    });

    render(
      <MemoryRouter initialEntries={["/delivery"]}>
        <Routes>
          <Route path="/" element={<LoginState />} />
          <Route path="/delivery" element={<ProtectedRoute allowed={["delivery"]}><div>Delivery OK</div></ProtectedRoute>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("SESSION_EXPIRED")).toBeInTheDocument();
    expect(screen.queryByText("FORBIDDEN")).not.toBeInTheDocument();
  });

  it("reports a missing profile as a profile issue, not a permission failure", () => {
    useAuthMock.mockReturnValue({
      loading: false,
      user: { id: "delivery-1" },
      profile: null,
      authError: { code: "PROFILE_UNAVAILABLE" },
      mfaLevel: null,
      hasVerifiedMfaFactor: false,
    });

    render(
      <MemoryRouter initialEntries={["/delivery"]}>
        <Routes>
          <Route path="/" element={<LoginState />} />
          <Route path="/delivery" element={<ProtectedRoute allowed={["delivery"]}><div>Delivery OK</div></ProtectedRoute>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("PROFILE_UNAVAILABLE")).toBeInTheDocument();
    expect(screen.queryByText("FORBIDDEN")).not.toBeInTheDocument();
  });

  it("allows admin sessions with aal2", () => {
    useAuthMock.mockReturnValue({
      loading: false,
      user: { id: "admin-1" },
      profile: { role: "admin", employment_status: true },
      mfaLevel: "aal2",
      hasVerifiedMfaFactor: true,
    });

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route
            path="/dashboard"
            element={<ProtectedRoute allowed={["admin"]}><div>Admin OK</div></ProtectedRoute>}
          />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Admin OK")).toBeInTheDocument();
  });

  it("allows admin sessions without an enrolled MFA factor", () => {
    useAuthMock.mockReturnValue({
      loading: false,
      user: { id: "admin-1" },
      profile: { role: "admin", employment_status: true },
      mfaLevel: "aal1",
      hasVerifiedMfaFactor: false,
    });

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route
            path="/dashboard"
            element={<ProtectedRoute allowed={["admin"]}><div>Admin OK</div></ProtectedRoute>}
          />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Admin OK")).toBeInTheDocument();
  });
});
