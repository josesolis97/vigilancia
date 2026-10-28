import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { PuntoRondaGuardia } from "../application/consultas-guardia";
import { PuntosRonda, siguientePunto } from "./puntos-ronda";

const puntos: PuntoRondaGuardia[] = [
  { id: "a", nombre: "Portón", orden: 1, escaneado: true },
  { id: "b", nombre: "Depósito", orden: 2, escaneado: false },
  { id: "c", nombre: "Techo", orden: 3, escaneado: false },
];

describe("siguientePunto", () => {
  it("es el de menor orden sin escanear", () => {
    expect(siguientePunto(puntos)?.id).toBe("b");
  });
  it("ignora el orden del arreglo", () => {
    expect(siguientePunto([puntos[2], puntos[1], puntos[0]])?.id).toBe("b");
  });
  it("es null si estan todos", () => {
    expect(
      siguientePunto(puntos.map((p) => ({ ...p, escaneado: true }))),
    ).toBeNull();
  });
});

describe("PuntosRonda", () => {
  it("lista cada punto con su estado en texto (no solo color)", () => {
    render(<PuntosRonda puntos={puntos} ordenObligatorio={false} />);
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(within(items[0]).getByText("Escaneado")).toBeInTheDocument();
    expect(within(items[1]).getByText("Pendiente")).toBeInTheDocument();
  });

  it("con orden obligatorio senala el siguiente punto", () => {
    render(<PuntosRonda puntos={puntos} ordenObligatorio />);
    const items = screen.getAllByRole("listitem");
    expect(within(items[1]).getByText("Siguiente")).toBeInTheDocument();
    expect(within(items[2]).queryByText("Siguiente")).not.toBeInTheDocument();
    // El siguiente no repite "Pendiente"; los demas pendientes si lo muestran.
    expect(within(items[1]).queryByText("Pendiente")).not.toBeInTheDocument();
    expect(within(items[2]).getByText("Pendiente")).toBeInTheDocument();
    expect(screen.getByText(/en este orden/i)).toBeInTheDocument();
  });

  it("sin orden obligatorio no senala siguiente y dice que el orden es libre", () => {
    render(<PuntosRonda puntos={puntos} ordenObligatorio={false} />);
    expect(screen.queryByText("Siguiente")).not.toBeInTheDocument();
    expect(screen.getByText(/en cualquier orden/i)).toBeInTheDocument();
  });

  it("muestra el numero de orden", () => {
    render(<PuntosRonda puntos={puntos} ordenObligatorio />);
    expect(screen.getByText("3")).toBeInTheDocument();
  });
});
