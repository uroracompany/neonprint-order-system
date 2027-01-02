import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ProductionAssignmentModal from "../components/orders/ProductionAssignmentModal";

const { from } = vi.hoisted(() => ({
  from: vi.fn(),
}));

vi.mock("../../supabaseClient", () => ({
  supabase: { from },
}));

const areaRows = [
  { code: "digital", label: "Digital", producer_role: "digital_producer", is_active: true },
  { code: "dtf", label: "DTF", producer_role: "dtf_producer", is_active: true },
  { code: "ploteo", label: "Ploteo", producer_role: "ploteo_producer", is_active: true },
];

const activeUsers = [
  {
    id: "digital-user",
    name: "Ana Digital",
    email: "ana.digital@example.test",
    role: "digital_producer",
    employment_status: true,
    deleted_at: null,
  },
  {
    id: "ploteo-user",
    name: "Pablo Ploteo",
    email: "pablo.ploteo@example.test",
    role: "ploteo_producer",
    employment_status: true,
    deleted_at: null,
  },
];

const baseOrder = {
  id: "12345678-1234-1234-1234-123456789abc",
  client_name: "Cliente NeonPrint",
  description: "Orden de prueba",
  order_production_files: [
    {
      id: "file-digital-1",
      url: "https://example.test/digital-front.pdf",
      filename: "digital-front.pdf",
      production_area_code: "digital",
    },
    {
      id: "file-digital-2",
      url: "https://example.test/digital-back.pdf",
      filename: "digital-back.pdf",
      production_area_code: "digital",
    },
    {
      id: "file-ploteo-1",
      url: "https://example.test/ploteo.pdf",
      filename: "ploteo.pdf",
      production_area_code: "ploteo",
    },
  ],
};

const createQuery = (result) => {
  const promise = Promise.resolve(result);
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    in: vi.fn(() => query),
    or: vi.fn(() => query),
    order: vi.fn(() => query),
    is: vi.fn(() => query),
    then: (resolve, reject) => promise.then(resolve, reject),
  };
  return query;
};

const configureSupabase = ({ areas = areaRows, users = activeUsers, areasResult, usersResult } = {}) => {
  const areaQuery = createQuery(areasResult || { data: areas, error: null });
  const profileQuery = createQuery(usersResult || { data: users, error: null });

  from.mockImplementation((table) => {
    if (table === "production_areas") return areaQuery;
    if (table === "profiles") return profileQuery;
    throw new Error(`Unexpected Supabase table: ${table}`);
  });

  return { areaQuery, profileQuery };
};

const renderModal = (order = baseOrder, { busy = false, onClose = vi.fn(), onConfirm = vi.fn() } = {}) => {
  const view = render(
    <ProductionAssignmentModal onClose={onClose} onConfirm={onConfirm} order={order} busy={busy} />,
  );

  return { ...view, onClose, onConfirm };
};

describe("ProductionAssignmentModal", () => {
  beforeEach(() => {
    from.mockReset();
  });

  it("loads participating areas and confirms the exact assignment object", async () => {
    const { areaQuery, profileQuery } = configureSupabase();
    const user = userEvent.setup();
    const { onConfirm } = renderModal();

    const dialog = await screen.findByRole("dialog", { name: "Cambiar quién la hace" });
    const selects = await screen.findAllByRole("combobox");

    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription("Elige quién produce cada parte.");

    expect(screen.getByText("Digital")).toBeInTheDocument();
    expect(screen.getByText("Ploteo")).toBeInTheDocument();
    expect(screen.queryByText("DTF")).not.toBeInTheDocument();
    expect(screen.getByText("2 archivos")).toBeInTheDocument();
    expect(screen.getByText("1 archivo")).toBeInTheDocument();
    expect(selects).toHaveLength(2);
    expect(selects[0]).toBeInstanceOf(HTMLSelectElement);
    expect(selects[1]).toBeInstanceOf(HTMLSelectElement);
    expect(screen.getByRole("button", { name: "Cerrar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Volver" })).toBeEnabled();
    // Each area has a single active producer, so both are preselected (F1-08).
    expect(selects[0]).toHaveValue("digital-user");
    expect(selects[1]).toHaveValue("ploteo-user");
    expect(screen.getByRole("button", { name: "Guardar cambio" })).toBeEnabled();

    expect(areaQuery.select).toHaveBeenCalledWith("code,label,producer_role,leader_id");
    expect(areaQuery.eq).toHaveBeenCalledWith("is_active", true);
    expect(profileQuery.select).toHaveBeenCalledWith("id,name,email,role");
    expect(profileQuery.in).toHaveBeenCalledWith("role", ["digital_producer", "dtf_producer", "ploteo_producer", "semi_admin"]);
    expect(profileQuery.or).toHaveBeenCalledWith("employment_status.eq.true,employment_status.is.null");
    expect(profileQuery.is).toHaveBeenCalledWith("deleted_at", null);

    await user.selectOptions(selects[0], "digital-user");
    await user.selectOptions(selects[1], "ploteo-user");

    const saveButton = screen.getByRole("button", { name: "Guardar cambio" });
    expect(selects[0]).toHaveValue("digital-user");
    expect(selects[1]).toHaveValue("ploteo-user");
    expect(saveButton).toBeEnabled();

    await user.click(saveButton);

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith({
      digital: "digital-user",
      ploteo: "ploteo-user",
    });
  });

  it("sends the work of an area to its leader unless somebody chooses another person", async () => {
    configureSupabase({
      areas: areaRows.map((area) => (area.code === "ploteo" ? { ...area, leader_id: "leader" } : area)),
      users: [...activeUsers, { ...activeUsers[1], id: "leader", name: "Ramiro Líder" }],
    });
    const user = userEvent.setup();
    const { onConfirm } = renderModal();
    const ploteo = (await screen.findAllByRole("combobox"))[1];
    expect(ploteo).toHaveDisplayValue("Ramiro Líder (líder)");
    await user.selectOptions(ploteo, "ploteo-user");
    await user.click(screen.getByRole("button", { name: "Guardar cambio" }));
    expect(onConfirm).toHaveBeenCalledWith({ digital: "digital-user", ploteo: "ploteo-user" });
  });

  it("keeps the native selectors and actions accessible through the dialog contract", async () => {
    configureSupabase({
      areas: [areaRows[0]],
      users: [activeUsers[0]],
    });
    const onClose = vi.fn();
    const user = userEvent.setup();
    const { onConfirm } = renderModal({
      ...baseOrder,
      order_production_files: [baseOrder.order_production_files[0]],
    }, { onClose });

    const dialog = await screen.findByRole("dialog", { name: "Cambiar quién la hace" });
    const heading = screen.getByRole("heading", { name: "Cambiar quién la hace" });
    const description = await screen.findByText("Elige quién produce cada parte.");
    const select = screen.getByRole("combobox");
    const cancelButton = screen.getByRole("button", { name: "Volver" });
    const saveButton = screen.getByRole("button", { name: "Guardar cambio" });

    expect(dialog).toContainElement(heading);
    expect(dialog).toContainElement(description);
    expect(select).toHaveDisplayValue("Ana Digital");
    expect(select).toHaveValue("digital-user");
    expect(select).toHaveAccessibleName(/^Digital/);
    expect(cancelButton).toHaveAttribute("type", "button");
    expect(saveButton).toHaveAttribute("type", "button");
    expect(screen.getByRole("button", { name: "Cerrar" })).toHaveAttribute("type", "button");

    await user.click(cancelButton);

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("offers nothing when the order has no files", async () => {
    configureSupabase();
    renderModal({ ...baseOrder, order_production_files: [], order_file_url: null });
    await waitFor(() => expect(screen.queryByRole("status")).not.toBeInTheDocument());
    expect(screen.queryAllByRole("combobox")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Guardar cambio" })).toBeDisabled();
  });

  it("starts with who already has each area, and lets try again when its people cannot be read", async () => {
    const other = { ...activeUsers[0], id: "digital-other", name: "Otra Digital" };
    configureSupabase({ usersResult: { data: null, error: { message: "sin red" } } });
    const user = userEvent.setup();
    renderModal({ ...baseOrder, order_production_assignments: [{ production_area_code: "digital", assigned_to: "digital-other" }] });
    await screen.findByText("No se pudieron cargar las áreas y su gente.");
    configureSupabase({ users: [...activeUsers, other] });
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect((await screen.findAllByRole("combobox"))[0]).toHaveValue("digital-other");
  });

  it("shows an explicit no-active-user failure and keeps the area unavailable", async () => {
    configureSupabase({
      areas: [areaRows[0]],
      usersResult: { data: [], error: null },
    });
    const user = userEvent.setup();
    const { onConfirm } = renderModal({
      ...baseOrder,
      order_production_files: [baseOrder.order_production_files[0]],
    });

    expect(await screen.findByText("No hay nadie activo en esta área.")).toBeInTheDocument();
    expect(screen.getByRole("combobox")).toBeDisabled();
    const saveButton = screen.getByRole("button", { name: "Guardar cambio" });
    expect(saveButton).toBeDisabled();

    await user.click(saveButton);

    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("exposes the loading status and disables submission while options are pending", async () => {
    let resolveAreas;
    const areasPromise = new Promise((resolve) => {
      resolveAreas = resolve;
    });
    configureSupabase({ areasResult: areasPromise });
    renderModal();

    expect(await screen.findByRole("status")).toHaveTextContent("Cargando personas…");
    expect(screen.getByRole("button", { name: "Guardar cambio" })).toBeDisabled();

    resolveAreas({ data: areaRows, error: null });
    await waitFor(() => expect(screen.queryByRole("status")).not.toBeInTheDocument());
  });

  it("keeps selectors and both buttons disabled during the parent submission", async () => {
    configureSupabase({
      areas: [areaRows[0]],
      users: [activeUsers[0]],
    });
    renderModal({
      ...baseOrder,
      order_production_files: [baseOrder.order_production_files[0]],
    }, { busy: true });

    expect(await screen.findByRole("combobox")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Volver" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Guardando…" })).toBeDisabled();
  });
});
