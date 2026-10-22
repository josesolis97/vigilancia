import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { PlanListado } from "../application/consultas";
import { ListaPlanes } from "./lista-planes";

const plan = (extra: Partial<PlanListado> = {}): PlanListado => ({
  id: "p1",
  objetivoId: "o1",
  objetivoNombre: "Planta Norte",
  nombre: "Ronda perimetral",
  activo: true,
  ordenObligatorio: false,
  frecuencia: "cada_n_horas",
  cada_n_horas: 2,
  hora_inicio: "08:00:00",
  hora_fin: null,
  horarios: null,
  ventana_min: 30,
  tolerancia_min: 5,
  totalPuntos: 3,
  proximas: ["2026-10-21T11:00:00.000Z", "2026-10-21T13:00:00.000Z"],
  ...extra,
});

describe("ListaPlanes", () => {
  it("muestra un estado vacio explicito", () => {
    render(<ListaPlanes planes={[]} />);
    expect(
      screen.getByText(/todav.a no hay planes de ronda/i),
    ).toBeInTheDocument();
  });

  it("agrupa por objetivo y muestra frecuencia, ventana, puntos y proximas en hora local", () => {
    render(
      <ListaPlanes
        planes={[
          plan(),
          plan({
            id: "p2",
            objetivoId: "o2",
            objetivoNombre: "Deposito",
            nombre: "Cierre",
            frecuencia: "horarios_fijos",
            cada_n_horas: null,
            hora_inicio: null,
            horarios: ["22:00:00", "02:00:00"],
            ordenObligatorio: true,
            totalPuntos: 1,
            proximas: [],
          }),
        ]}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Planta Norte" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Deposito" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Ronda perimetral" }),
    ).toHaveAttribute("href", "/panel/rondas/p1");
    expect(screen.getByText("Cada 2 h desde las 08:00")).toBeInTheDocument();
    expect(screen.getByText("A las 02:00 y 22:00")).toBeInTheDocument();
    expect(screen.getAllByText(/30 min \+ 5 min de tolerancia/)).toHaveLength(
      2,
    );
    expect(screen.getByText("3 puntos")).toBeInTheDocument();
    expect(screen.getByText("1 punto")).toBeInTheDocument();
    expect(screen.getByText("Orden obligatorio")).toBeInTheDocument();
    // 11:00Z = 08:00 en Buenos Aires.
    expect(screen.getByText("21/10 08:00")).toBeInTheDocument();
    expect(screen.getByText("21/10 10:00")).toBeInTheDocument();
  });

  it("varios planes del mismo objetivo comparten un unico encabezado", () => {
    render(
      <ListaPlanes planes={[plan(), plan({ id: "p3", nombre: "Otra" })]} />,
    );
    expect(
      screen.getAllByRole("heading", { name: "Planta Norte" }),
    ).toHaveLength(1);
    expect(screen.getAllByRole("row")).toHaveLength(3);
  });

  it("marca los planes inactivos y no muestra proximas ejecuciones", () => {
    render(<ListaPlanes planes={[plan({ activo: false, proximas: [] })]} />);
    const fila = screen
      .getByRole("link", { name: "Ronda perimetral" })
      .closest("tr")!;
    expect(within(fila).getByText("Inactivo")).toBeInTheDocument();
    expect(within(fila).getByText("—")).toBeInTheDocument();
  });

  it("avisa cuando un plan activo no tiene puntos y no puede generar rondas", () => {
    render(<ListaPlanes planes={[plan({ totalPuntos: 0, proximas: [] })]} />);
    expect(screen.getByText(/sin puntos/i)).toBeInTheDocument();
  });
});
