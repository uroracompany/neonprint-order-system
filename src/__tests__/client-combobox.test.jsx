import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ClientNameAutocomplete, ClientSelect } from "../components/ui/ClientCombobox";

describe("client order controls", () => {
  const client = {
    id: "client-1",
    name: "JP MORGAN",
    phone: "8092932323",
  };

  it("permite seleccionar un cliente desde el select superior", async () => {
    const onSelect = vi.fn();

    render(
      <ClientSelect
        clients={[client]}
        value=""
        onSelect={onSelect}
        placeholder="Seleccionar cliente registrado"
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /seleccionar cliente registrado/i }));
    fireEvent.click(await screen.findByRole("option", { name: /jp morgan/i }));

    expect(onSelect).toHaveBeenCalledWith(client);
  });

  it("muestra loading en el select superior mientras cargan los clientes", () => {
    render(
      <ClientSelect
        clients={[]}
        value=""
        onSelect={() => {}}
        loading
        placeholder="Seleccionar cliente registrado"
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /seleccionar cliente registrado/i }));

    expect(screen.getByText("Cargando clientes...")).toBeInTheDocument();
    expect(screen.queryByText("No se encontraron clientes.")).not.toBeInTheDocument();
  });

  it("muestra empty state solo cuando el select superior termina sin clientes", () => {
    render(
      <ClientSelect
        clients={[]}
        value=""
        onSelect={() => {}}
        loading={false}
        placeholder="Seleccionar cliente registrado"
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /seleccionar cliente registrado/i }));

    expect(screen.getByText("No se encontraron clientes.")).toBeInTheDocument();
    expect(screen.queryByText("Cargando clientes...")).not.toBeInTheDocument();
  });

  it("muestra loading durante búsqueda async del select superior y luego resultados", async () => {
    let resolveSearch;
    const onSearch = vi.fn(() => new Promise((resolve) => {
      resolveSearch = resolve;
    }));

    render(
      <ClientSelect
        clients={[]}
        value=""
        onSelect={() => {}}
        onSearch={onSearch}
        placeholder="Seleccionar cliente registrado"
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /seleccionar cliente registrado/i }));
    fireEvent.change(screen.getByPlaceholderText("Buscar por nombre o telefono..."), { target: { value: "JP" } });

    expect(screen.getByText("Cargando clientes...")).toBeInTheDocument();
    expect(screen.queryByText("No se encontraron clientes.")).not.toBeInTheDocument();

    await waitFor(() => expect(onSearch).toHaveBeenLastCalledWith("JP"));
    expect(screen.getByText("Cargando clientes...")).toBeInTheDocument();

    resolveSearch([client]);

    expect(await screen.findByText("JP MORGAN")).toBeInTheDocument();
    expect(screen.queryByText("Cargando clientes...")).not.toBeInTheDocument();
  });

  it("ofrece Agregar cuando una búsqueda de cliente termina sin coincidencias", async () => {
    const onSearch = vi.fn().mockResolvedValue([]);
    const onAddNewClient = vi.fn();

    render(
      <ClientNameAutocomplete
        clients={[]}
        value=""
        onChange={() => {}}
        onSearch={onSearch}
        onSelect={() => {}}
        onAddNewClient={onAddNewClient}
        placeholder="Nombre del cliente"
      />
    );

    const input = screen.getByPlaceholderText("Nombre del cliente");
    fireEvent.focus(input);

    // Sin resultados → no se renderiza el menú
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(onSearch).not.toHaveBeenCalled();

    // Al escribir, se dispara la búsqueda pero aún no hay resultados
    fireEvent.change(input, { target: { value: "X" } });
    await waitFor(() => expect(onSearch).toHaveBeenLastCalledWith("X"));
    expect(await screen.findByRole("button", { name: "Agregar" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Agregar" }));
    expect(onAddNewClient).toHaveBeenCalledWith("X");
  });

  it("el autocomplete muestra sugerencias y permite seleccionar con Enter", async () => {
    const onSearch = vi.fn().mockResolvedValue([client]);
    const onSelect = vi.fn();
    const onChange = vi.fn();

    render(
      <ClientNameAutocomplete
        clients={[]}
        value=""
        onChange={onChange}
        onSearch={onSearch}
        onSelect={onSelect}
        placeholder="Nombre del cliente"
      />
    );

    const input = screen.getByPlaceholderText("Nombre del cliente");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "J" } });

    await waitFor(() => expect(onSearch).toHaveBeenLastCalledWith("J"));
    expect(await screen.findByText("JP MORGAN")).toBeInTheDocument();

    fireEvent.keyDown(input, { key: "Enter" });

    expect(onChange).toHaveBeenCalledWith("J");
    expect(onSelect).toHaveBeenCalledWith(client);
  });
});
