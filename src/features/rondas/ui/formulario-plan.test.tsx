import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { EstadoPlan } from "../application/acciones";
import { FormularioPlan, type ValoresPlan } from "./formulario-plan";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const exito: EstadoPlan = { errores: {}, mensaje: null, ok: false };
const accion = vi.fn(async (): Promise<EstadoPlan> => exito);

const valores: ValoresPlan = {
  nombre: "Ronda perimetral",
  frecuencia: "cada_n_horas",
  cada_n_horas: "2",
  hora_inicio: "08:00",
  hora_fin: "",
  horarios: "",
  ventana_min: "45",
  tolerancia_min: "10",
  orden_obligatorio: false,
};

function montar(props: Partial<Parameters<typeof FormularioPlan>[0]> = {}) {
  render(
    <FormularioPlan
      accion={accion}
      etiquetaGuardar="Guardar plan"
      {...props}
    />,
  );
}

describe("FormularioPlan", () => {
  it("parte con los valores del plan", () => {
    montar({ valores });
    expect(screen.getByLabelText(/^nombre/i)).toHaveValue("Ronda perimetral");
    expect(screen.getByLabelText(/repetir cada/i)).toHaveValue(2);
    expect(screen.getByLabelText(/hora de inicio/i)).toHaveValue("08:00");
    expect(screen.getByLabelText(/duraci.n de la ventana/i)).toHaveValue(45);
    expect(screen.getByLabelText(/tolerancia/i)).toHaveValue(10);
    expect(screen.getByLabelText(/orden obligatorio/i)).not.toBeChecked();
  });

  it("muestra los campos segun la frecuencia elegida", async () => {
    montar({ valores });
    expect(screen.queryByLabelText(/horarios fijos/i)).toBeNull();
    await userEvent.selectOptions(
      screen.getByLabelText(/frecuencia/i),
      "horarios_fijos",
    );
    expect(screen.getByLabelText(/horarios fijos/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/repetir cada/i)).toBeNull();
    expect(screen.queryByLabelText(/hora de inicio/i)).toBeNull();
  });

  it("al crear exige elegir el objetivo", () => {
    montar({
      valores,
      objetivos: [
        { id: "o1", nombre: "Planta Norte" },
        { id: "o2", nombre: "Deposito" },
      ],
    });
    const select = screen.getByLabelText(/objetivo/i);
    expect(select).toBeRequired();
    expect(
      screen.getByRole("option", { name: "Deposito" }),
    ).toBeInTheDocument();
  });

  it("al editar no ofrece cambiar el objetivo", () => {
    montar({ valores });
    expect(screen.queryByLabelText(/objetivo/i)).toBeNull();
  });

  it("muestra los errores de validacion del servidor junto al campo", async () => {
    const conErrores = vi.fn(async (): Promise<EstadoPlan> => ({
      errores: {
        ventana_min: "La ventana debe ser un entero mayor a 0 (minutos).",
      },
      mensaje: null,
      ok: false,
    }));
    montar({ valores, accion: conErrores });
    await userEvent.click(screen.getByRole("button", { name: "Guardar plan" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /ventana debe ser/i,
    );
  });

  it("conserva lo escrito cuando el servidor devuelve errores de validacion", async () => {
    const conErrores = vi.fn(async (): Promise<EstadoPlan> => ({
      errores: { horarios: "Horario inválido." },
      mensaje: null,
      ok: false,
    }));
    montar({ valores, accion: conErrores });
    const nombre = screen.getByLabelText(/^nombre/i);
    await userEvent.clear(nombre);
    await userEvent.type(nombre, "Otro nombre");
    await userEvent.selectOptions(
      screen.getByLabelText(/frecuencia/i),
      "horarios_fijos",
    );
    await userEvent.type(screen.getByLabelText(/horarios fijos/i), "25:00");
    await userEvent.click(screen.getByRole("button", { name: "Guardar plan" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/inválido/i);
    expect(screen.getByLabelText(/^nombre/i)).toHaveValue("Otro nombre");
    expect(screen.getByLabelText(/frecuencia/i)).toHaveValue("horarios_fijos");
    expect(screen.getByLabelText(/horarios fijos/i)).toHaveValue("25:00");
  });

  it("explica que los cambios no alteran las rondas ya generadas", () => {
    montar({ valores, avisoSnapshot: true });
    expect(screen.getByText(/ya generadas conservan/i)).toBeInTheDocument();
  });
});
