import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ResumenPanel } from "./resumen-panel";

describe("ResumenPanel", () => {
  it("muestra los indicadores principales", () => {
    render(
      <ResumenPanel
        resumen={{ objetivosActivos: 4, puntosActivos: 17, enTurno: [] }}
      />,
    );
    expect(screen.getByText("Objetivos activos").nextSibling).toHaveTextContent(
      "4",
    );
    expect(screen.getByText("Puntos de control").nextSibling).toHaveTextContent(
      "17",
    );
    expect(screen.getByText("Guardias en turno").nextSibling).toHaveTextContent(
      "0",
    );
  });

  it("sin guardias en turno muestra un estado vacio", () => {
    render(
      <ResumenPanel
        resumen={{ objetivosActivos: 1, puntosActivos: 1, enTurno: [] }}
      />,
    );
    expect(screen.getByText(/nadie est. en turno/i)).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("lista a cada guardia en turno con su objetivo y hora de ingreso", () => {
    render(
      <ResumenPanel
        resumen={{
          objetivosActivos: 1,
          puntosActivos: 2,
          enTurno: [
            {
              guardia: "Ana Gomez",
              objetivo: "Planta Norte",
              desde: "2026-01-01T11:30:00Z",
            },
          ],
        }}
      />,
    );
    const tabla = screen.getByRole("table");
    const fila = within(tabla).getByRole("row", { name: /ana gomez/i });
    expect(fila).toHaveTextContent("Planta Norte");
    expect(fila).toHaveTextContent("08:30");
  });
});
