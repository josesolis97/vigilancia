import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { EjecucionHoy } from "../application/consultas";
import { RondasDeHoy } from "./rondas-de-hoy";

const ejecucion = (extra: Partial<EjecucionHoy> = {}): EjecucionHoy => ({
  id: "e1",
  programadaInicio: "2026-10-21T11:00:00.000Z",
  ventanaFin: "2026-10-21T11:35:00.000Z",
  estado: "pendiente",
  sincronizadaTarde: false,
  objetivoNombre: "Planta Norte",
  planNombre: "Ronda perimetral",
  ...extra,
});

describe("RondasDeHoy", () => {
  it("muestra un estado vacio explicito", () => {
    render(<RondasDeHoy ejecuciones={[]} />);
    expect(
      screen.getByText(/no hay rondas programadas para hoy/i),
    ).toBeInTheDocument();
  });

  it("lista hora de inicio y cierre en hora local, objetivo, ronda y estado", () => {
    render(<RondasDeHoy ejecuciones={[ejecucion()]} />);
    const fila = screen.getByText("Ronda perimetral").closest("tr")!;
    expect(within(fila).getByText("08:00")).toBeInTheDocument();
    expect(within(fila).getByText("08:35")).toBeInTheDocument();
    expect(within(fila).getByText("Planta Norte")).toBeInTheDocument();
    expect(within(fila).getByText("Pendiente")).toBeInTheDocument();
  });

  it("el nombre de la ronda enlaza al detalle de la ejecucion", () => {
    render(<RondasDeHoy ejecuciones={[ejecucion({ id: "abc" })]} />);
    expect(
      screen.getByRole("link", { name: "Ronda perimetral" }),
    ).toHaveAttribute("href", "/panel/rondas/ejecuciones/abc");
  });

  it("resalta vencidas y las sincronizadas tarde", () => {
    render(
      <RondasDeHoy
        ejecuciones={[
          ejecucion({ id: "e2", estado: "vencida" }),
          ejecucion({ id: "e3", estado: "completa", sincronizadaTarde: true }),
        ]}
      />,
    );
    expect(screen.getByText("Vencida")).toBeInTheDocument();
    expect(screen.getByText("Sincronizada tarde")).toBeInTheDocument();
  });

  it("cuenta las pendientes en el resumen", () => {
    render(
      <RondasDeHoy
        ejecuciones={[
          ejecucion({ id: "a" }),
          ejecucion({ id: "b" }),
          ejecucion({ id: "c", estado: "completa" }),
          ejecucion({ id: "d", estado: "vencida" }),
        ]}
      />,
    );
    expect(screen.getByText(/2 pendientes de 4/i)).toBeInTheDocument();
  });
});
