import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { EjecucionDetalle } from "../application/consultas-ejecucion";
import { construirDetalle } from "../domain/detalle-ejecucion";
import { DetalleEjecucion } from "./detalle-ejecucion";

const puntos = [
  { id: "a", nombre: "Portón", orden: 1 },
  { id: "b", nombre: "Depósito", orden: 2 },
];
const FIN = "2026-10-21T11:35:00.000Z";

function ejecucion(
  escaneos: Parameters<typeof construirDetalle>[1],
  extra: Partial<EjecucionDetalle> = {},
): EjecucionDetalle {
  return {
    id: "e1",
    planNombre: "Perimetral",
    objetivoNombre: "Planta Norte",
    estado: "incompleta",
    sincronizadaTarde: false,
    ordenObligatorio: true,
    programadaInicio: "2026-10-21T11:00:00.000Z",
    ventanaFin: FIN,
    tz: "America/Argentina/Buenos_Aires",
    detalle: construirDetalle(puntos, escaneos, FIN),
    ...extra,
  };
}
const esc = (
  id: string,
  extra: Partial<Parameters<typeof construirDetalle>[1][number]> = {},
) => ({
  id,
  puntoId: "a",
  tokenLeido: "tok",
  guardiaNombre: "Ana Pérez",
  dispositivoEn: "2026-10-21T11:05:00.000Z",
  servidorEn: "2026-10-21T11:05:02.000Z",
  precisionM: 12.4,
  distanciaM: 8.6,
  valido: true,
  motivos: [] as never[],
  relojSospechoso: false,
  ...extra,
});

describe("DetalleEjecucion (panel)", () => {
  it("encabezado: ronda, objetivo, ventana en hora local, estado y progreso", () => {
    render(<DetalleEjecucion ejecucion={ejecucion([esc("1")])} />);
    expect(
      screen.getByRole("heading", { name: "Perimetral" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Planta Norte/)).toBeInTheDocument();
    expect(screen.getByText(/08:00 a 08:35/)).toBeInTheDocument();
    expect(screen.getByText("Incompleta")).toBeInTheDocument();
    expect(screen.getByText(/1 de 2 puntos/)).toBeInTheDocument();
  });

  it("lista cada punto del snapshot con estado en texto", () => {
    render(<DetalleEjecucion ejecucion={ejecucion([esc("1")])} />);
    const portón = screen
      .getByText("Portón")
      .closest("[data-slot=card]") as HTMLElement;
    expect(within(portón).getByText("Escaneado")).toBeInTheDocument();
    const dep = screen
      .getByText("Depósito")
      .closest("[data-slot=card]") as HTMLElement;
    expect(within(dep).getByText("Pendiente")).toBeInTheDocument();
    expect(within(dep).getByText(/sin escaneos/i)).toBeInTheDocument();
  });

  it("muestra guardia, distancia y precision redondeadas, y horas local", () => {
    render(<DetalleEjecucion ejecucion={ejecucion([esc("1")])} />);
    const fila = screen.getByText("Ana Pérez").closest("tr")!;
    expect(within(fila).getByText("9 m")).toBeInTheDocument();
    expect(within(fila).getByText("12 m")).toBeInTheDocument();
    expect(within(fila).getByText("08:05:00")).toBeInTheDocument();
    expect(within(fila).getByText("Válido")).toBeInTheDocument();
  });

  it("un escaneo invalido muestra sus motivos en espanol", () => {
    render(
      <DetalleEjecucion
        ejecucion={ejecucion([
          esc("1", {
            valido: false,
            motivos: ["fuera_de_radio", "precision_baja"],
            distanciaM: 90,
            precisionM: 80,
          }),
        ])}
      />,
    );
    const fila = screen.getByText("Ana Pérez").closest("tr")!;
    expect(within(fila).getByText("No válido")).toBeInTheDocument();
    expect(
      within(fila).getByText(/Fuera del radio del punto/),
    ).toBeInTheDocument();
    expect(
      within(fila).getByText(/Precisión insuficiente/),
    ).toBeInTheDocument();
  });

  it("senala reloj sospechoso y llegada tardia", () => {
    render(
      <DetalleEjecucion
        ejecucion={ejecucion([
          esc("1", {
            relojSospechoso: true,
            servidorEn: "2026-10-21T12:30:00.000Z",
          }),
        ])}
      />,
    );
    expect(screen.getByText("Reloj sospechoso")).toBeInTheDocument();
    expect(screen.getByText("Sincronizado tarde")).toBeInTheDocument();
  });

  it("indica ronda sincronizada tarde", () => {
    render(
      <DetalleEjecucion
        ejecucion={ejecucion([esc("1")], { sincronizadaTarde: true })}
      />,
    );
    expect(screen.getByText("Ronda sincronizada tarde")).toBeInTheDocument();
  });

  it("escaneos sueltos aparecen en su propia seccion", () => {
    render(
      <DetalleEjecucion
        ejecucion={ejecucion([
          esc("1", {
            puntoId: null,
            valido: false,
            motivos: ["token_desconocido"],
            distanciaM: null,
          }),
        ])}
      />,
    );
    expect(
      screen.getByRole("heading", { name: /otros intentos/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/código desconocido/i)).toBeInTheDocument();
  });

  it("sin escaneos: no muestra la seccion de otros intentos", () => {
    render(<DetalleEjecucion ejecucion={ejecucion([])} />);
    expect(
      screen.queryByRole("heading", { name: /otros intentos/i }),
    ).not.toBeInTheDocument();
  });
});
