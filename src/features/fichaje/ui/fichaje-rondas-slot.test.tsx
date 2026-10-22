import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { FichajeContainer } from "./fichaje-container";

const base = {
  objetivos: [{ id: "o1", nombre: "Planta Norte" }],
  precisionMaxM: 50,
  enviar: vi.fn(),
};

describe("FichajeContainer: espacio para rondas de hoy", () => {
  it("muestra el contenido de rondas cuando hay turno", () => {
    render(
      <FichajeContainer
        {...base}
        turnoInicial={{ objetivoId: "o1", desde: "2026-10-21T11:00:00.000Z" }}
        rondas={<p>Rondas de hoy (slot)</p>}
      />,
    );
    expect(screen.getByText("Rondas de hoy (slot)")).toBeInTheDocument();
  });

  it("no muestra rondas fuera de turno", () => {
    render(
      <FichajeContainer
        {...base}
        turnoInicial={null}
        rondas={<p>Rondas de hoy (slot)</p>}
      />,
    );
    expect(screen.queryByText("Rondas de hoy (slot)")).not.toBeInTheDocument();
  });
});
