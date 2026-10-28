import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { EstadoTipo } from "../application/acciones-tipos";
import { FormularioTipo } from "./formulario-tipo";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const vacio: EstadoTipo = { errores: {}, mensaje: null, ok: false };

beforeEach(() => vi.clearAllMocks());

describe("FormularioTipo", () => {
  it("parte con los valores del tipo y con gravedad sin elegir al crear", () => {
    const { unmount } = render(
      <FormularioTipo
        accion={vi.fn(async () => vacio)}
        etiquetaGuardar="Crear"
      />,
    );
    expect(screen.getByLabelText(/^nombre/i)).toHaveValue("");
    expect(screen.getByLabelText(/gravedad/i)).toHaveValue("");
    expect(screen.getByLabelText(/exigir foto/i)).not.toBeChecked();
    unmount();

    render(
      <FormularioTipo
        accion={vi.fn(async () => vacio)}
        etiquetaGuardar="Guardar"
        valores={{ nombre: "Robo", gravedad: "critica", requiere_foto: true }}
      />,
    );
    expect(screen.getByLabelText(/^nombre/i)).toHaveValue("Robo");
    expect(screen.getByLabelText(/gravedad/i)).toHaveValue("critica");
    expect(screen.getByLabelText(/exigir foto/i)).toBeChecked();
  });

  it("ofrece las cuatro gravedades con su etiqueta", () => {
    render(
      <FormularioTipo
        accion={vi.fn(async () => vacio)}
        etiquetaGuardar="Crear"
      />,
    );
    const opciones = screen
      .getAllByRole("option")
      .map((o) => o.textContent)
      .filter((t) => !/eleg/i.test(t ?? ""));
    expect(opciones).toEqual(["Informativa", "Media", "Alta", "Crítica"]);
  });

  it("envia los datos del formulario a la accion", async () => {
    const accion = vi.fn<(p: EstadoTipo, d: FormData) => Promise<EstadoTipo>>(
      async () => vacio,
    );
    render(<FormularioTipo accion={accion} etiquetaGuardar="Crear" />);
    await userEvent.type(screen.getByLabelText(/^nombre/i), "Portón abierto");
    await userEvent.selectOptions(screen.getByLabelText(/gravedad/i), "alta");
    await userEvent.click(screen.getByLabelText(/exigir foto/i));
    await userEvent.click(screen.getByRole("button", { name: "Crear" }));
    await waitFor(() => expect(accion).toHaveBeenCalledTimes(1));
    const datos = accion.mock.calls[0][1];
    expect(datos.get("nombre")).toBe("Portón abierto");
    expect(datos.get("gravedad")).toBe("alta");
    expect(datos.get("requiere_foto")).toBe("on");
  });

  it("muestra los errores de validacion SIN perder lo escrito", async () => {
    const accion = vi.fn(async (): Promise<EstadoTipo> => ({
      errores: { nombre: "Ese nombre no es válido." },
      mensaje: null,
      ok: false,
    }));
    render(<FormularioTipo accion={accion} etiquetaGuardar="Crear" />);
    await userEvent.type(screen.getByLabelText(/^nombre/i), "Ruido molesto");
    await userEvent.selectOptions(screen.getByLabelText(/gravedad/i), "media");
    await userEvent.click(screen.getByRole("button", { name: "Crear" }));
    expect(
      await screen.findByText("Ese nombre no es válido."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/gravedad/i)).toHaveValue("media");
    expect(screen.getByLabelText(/^nombre/i)).toHaveValue("Ruido molesto");
  });

  it("al guardar avisa con un toast y llama alExito", async () => {
    const alExito = vi.fn();
    const accion = vi.fn(async (): Promise<EstadoTipo> => ({
      ...vacio,
      ok: true,
    }));
    render(
      <FormularioTipo
        accion={accion}
        etiquetaGuardar="Crear"
        alExito={alExito}
      />,
    );
    await userEvent.type(screen.getByLabelText(/^nombre/i), "X");
    await userEvent.selectOptions(screen.getByLabelText(/gravedad/i), "info");
    await userEvent.click(screen.getByRole("button", { name: "Crear" }));
    await waitFor(() => expect(alExito).toHaveBeenCalledTimes(1));
    expect(toast.success).toHaveBeenCalledWith("Tipo guardado.");
  });

  it("un error del servidor se informa con un toast y no cierra", async () => {
    const alExito = vi.fn();
    const accion = vi.fn(async (): Promise<EstadoTipo> => ({
      errores: {},
      mensaje: "Ya existe un tipo con ese nombre.",
      ok: false,
    }));
    render(
      <FormularioTipo
        accion={accion}
        etiquetaGuardar="Crear"
        alExito={alExito}
      />,
    );
    await userEvent.type(screen.getByLabelText(/^nombre/i), "X");
    await userEvent.selectOptions(screen.getByLabelText(/gravedad/i), "info");
    await userEvent.click(screen.getByRole("button", { name: "Crear" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Ya existe un tipo con ese nombre.",
      ),
    );
    expect(alExito).not.toHaveBeenCalled();
  });

  it("la gravedad y el nombre son obligatorios para el navegador", () => {
    render(
      <FormularioTipo
        accion={vi.fn(async () => vacio)}
        etiquetaGuardar="Crear"
      />,
    );
    expect(screen.getByLabelText(/gravedad/i)).toBeRequired();
    expect(screen.getByLabelText(/^nombre/i)).toBeRequired();
  });

  it("el envio no navega (se cancela el submit nativo)", () => {
    render(
      <FormularioTipo
        accion={vi.fn(async () => vacio)}
        etiquetaGuardar="Crear"
      />,
    );
    const form = screen.getByRole("button", { name: "Crear" }).closest("form")!;
    // fireEvent devuelve false cuando el handler llamo a preventDefault.
    expect(fireEvent.submit(form)).toBe(false);
  });

  it("deshabilita el boton mientras se guarda (evita doble envio)", async () => {
    let terminar: (e: EstadoTipo) => void = () => {};
    const accion = vi.fn(
      () => new Promise<EstadoTipo>((resolver) => (terminar = resolver)),
    );
    render(<FormularioTipo accion={accion} etiquetaGuardar="Crear" />);
    await userEvent.type(screen.getByLabelText(/^nombre/i), "X");
    await userEvent.selectOptions(screen.getByLabelText(/gravedad/i), "info");
    await userEvent.click(screen.getByRole("button", { name: "Crear" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Crear" })).toBeDisabled(),
    );
    terminar(vacio);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Crear" })).toBeEnabled(),
    );
  });
});
