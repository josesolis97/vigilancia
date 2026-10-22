import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { EstadoCorreccion } from "../application/acciones";
import { FormularioCorreccion } from "./formulario-correccion";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const vacio: EstadoCorreccion = { errores: {}, mensaje: null, ok: false };
const tipos = [
  {
    id: "t1",
    nombre: "Robo",
    gravedad: "critica" as const,
    requiere_foto: true,
    activo: true,
  },
  {
    id: "t2",
    nombre: "Viejo",
    gravedad: "info" as const,
    requiere_foto: false,
    activo: false,
  },
  {
    id: "t3",
    nombre: "Ruido",
    gravedad: "media" as const,
    requiere_foto: false,
    activo: true,
  },
];

beforeEach(() => vi.clearAllMocks());

describe("FormularioCorreccion", () => {
  it("parte con el tipo y el texto de la novedad a corregir", () => {
    render(
      <FormularioCorreccion
        accion={vi.fn(async () => vacio)}
        tipos={tipos}
        tipoActualId="t1"
        textoActual="Texto original"
      />,
    );
    expect(screen.getByLabelText(/tipo de novedad/i)).toHaveValue("t1");
    expect(screen.getByLabelText(/texto corregido/i)).toHaveValue(
      "Texto original",
    );
  });

  it("ofrece los tipos activos y, ademas, el tipo actual aunque este desactivado", () => {
    render(
      <FormularioCorreccion
        accion={vi.fn(async () => vacio)}
        tipos={tipos}
        tipoActualId="t2"
        textoActual="x"
      />,
    );
    const nombres = screen.getAllByRole("option").map((o) => o.textContent);
    expect(nombres).toEqual(
      expect.arrayContaining(["Robo", "Ruido", "Viejo (desactivado)"]),
    );
  });

  it("preselecciona el tipo actual aunque no sea el primero de la lista", () => {
    render(
      <FormularioCorreccion
        accion={vi.fn(async () => vacio)}
        tipos={tipos}
        tipoActualId="t3"
        textoActual="x"
      />,
    );
    expect(screen.getByLabelText(/tipo de novedad/i)).toHaveValue("t3");
  });

  it("el envio no navega (se cancela el submit nativo)", () => {
    render(
      <FormularioCorreccion
        accion={vi.fn(async () => vacio)}
        tipos={tipos}
        tipoActualId="t1"
        textoActual="x"
      />,
    );
    const form = screen
      .getByRole("button", { name: /guardar corrección/i })
      .closest("form")!;
    expect(fireEvent.submit(form)).toBe(false);
  });

  it("deshabilita el boton mientras se guarda", async () => {
    let terminar: (e: EstadoCorreccion) => void = () => {};
    const accion = vi.fn(
      () => new Promise<EstadoCorreccion>((r) => (terminar = r)),
    );
    render(
      <FormularioCorreccion
        accion={accion}
        tipos={tipos}
        tipoActualId="t1"
        textoActual="x"
      />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: /guardar corrección/i }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /guardar corrección/i }),
      ).toBeDisabled(),
    );
    terminar(vacio);
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /guardar corrección/i }),
      ).toBeEnabled(),
    );
  });

  it("un tipo desactivado que NO es el actual no se ofrece", () => {
    render(
      <FormularioCorreccion
        accion={vi.fn(async () => vacio)}
        tipos={tipos}
        tipoActualId="t1"
        textoActual="x"
      />,
    );
    const nombres = screen.getAllByRole("option").map((o) => o.textContent);
    expect(nombres).not.toContain("Viejo (desactivado)");
    expect(nombres).not.toContain("Viejo");
  });

  it("envia tipo y texto; al guardar avisa y llama alExito", async () => {
    const alExito = vi.fn();
    const accion = vi.fn<
      (p: EstadoCorreccion, d: FormData) => Promise<EstadoCorreccion>
    >(async () => ({ ...vacio, ok: true }));
    render(
      <FormularioCorreccion
        accion={accion}
        tipos={tipos}
        tipoActualId="t1"
        textoActual="Original"
        alExito={alExito}
      />,
    );
    await userEvent.selectOptions(
      screen.getByLabelText(/tipo de novedad/i),
      "t3",
    );
    await userEvent.clear(screen.getByLabelText(/texto corregido/i));
    await userEvent.type(
      screen.getByLabelText(/texto corregido/i),
      "Dato correcto",
    );
    await userEvent.click(
      screen.getByRole("button", { name: /guardar corrección/i }),
    );
    await waitFor(() => expect(alExito).toHaveBeenCalledTimes(1));
    const datos = accion.mock.calls[0][1];
    expect(datos.get("tipo")).toBe("t3");
    expect(datos.get("texto")).toBe("Dato correcto");
    expect(toast.success).toHaveBeenCalledWith("Corrección guardada.");
  });

  it("muestra errores de validacion sin perder lo escrito y un error de servidor con toast", async () => {
    const accion = vi
      .fn<(p: EstadoCorreccion, d: FormData) => Promise<EstadoCorreccion>>()
      .mockResolvedValueOnce({
        errores: { texto: "Contá qué pasó." },
        mensaje: null,
        ok: false,
      })
      .mockResolvedValueOnce({
        errores: {},
        mensaje: "Esa novedad ya fue corregida.",
        ok: false,
      });
    render(
      <FormularioCorreccion
        accion={accion}
        tipos={tipos}
        tipoActualId="t1"
        textoActual="Original"
      />,
    );
    await userEvent.type(
      screen.getByLabelText(/texto corregido/i),
      " ampliado",
    );
    await userEvent.click(
      screen.getByRole("button", { name: /guardar corrección/i }),
    );
    expect(await screen.findByText("Contá qué pasó.")).toBeInTheDocument();
    expect(screen.getByLabelText(/texto corregido/i)).toHaveValue(
      "Original ampliado",
    );
    await userEvent.click(
      screen.getByRole("button", { name: /guardar corrección/i }),
    );
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Esa novedad ya fue corregida."),
    );
  });
});
