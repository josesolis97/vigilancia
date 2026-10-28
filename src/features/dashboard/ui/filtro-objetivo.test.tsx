import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { FiltroObjetivo } from "./filtro-objetivo";

const objetivos = [
  { id: "o1", nombre: "Planta Norte" },
  { id: "o2", nombre: "Depósito" },
];

describe("FiltroObjetivo (R7.3)", () => {
  it("ofrece 'Todos los objetivos' y cada objetivo", () => {
    render(
      <FiltroObjetivo
        objetivos={objetivos}
        valor={null}
        alCambiar={() => {}}
      />,
    );
    const opciones = screen
      .getAllByRole("option")
      .map((o) => (o as HTMLOptionElement).textContent);
    expect(opciones).toEqual([
      "Todos los objetivos",
      "Planta Norte",
      "Depósito",
    ]);
  });

  it("sin filtro el selector esta en 'Todos'", () => {
    render(
      <FiltroObjetivo
        objetivos={objetivos}
        valor={null}
        alCambiar={() => {}}
      />,
    );
    expect(screen.getByLabelText("Objetivo")).toHaveValue("");
  });

  it("refleja el objetivo elegido", () => {
    render(
      <FiltroObjetivo objetivos={objetivos} valor="o2" alCambiar={() => {}} />,
    );
    expect(screen.getByLabelText("Objetivo")).toHaveValue("o2");
  });

  it("elegir un objetivo avisa su id; volver a 'Todos' avisa null", async () => {
    const user = userEvent.setup();
    const alCambiar = vi.fn();
    render(
      <FiltroObjetivo objetivos={objetivos} valor="o1" alCambiar={alCambiar} />,
    );
    await user.selectOptions(screen.getByLabelText("Objetivo"), "o2");
    expect(alCambiar).toHaveBeenLastCalledWith("o2");
    await user.selectOptions(screen.getByLabelText("Objetivo"), "");
    expect(alCambiar).toHaveBeenLastCalledWith(null);
  });

  it("sin objetivos solo queda 'Todos'", () => {
    render(<FiltroObjetivo objetivos={[]} valor={null} alCambiar={() => {}} />);
    expect(screen.getAllByRole("option")).toHaveLength(1);
  });
});
