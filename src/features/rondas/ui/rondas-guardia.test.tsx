import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { RondaGuardia } from "../application/consultas-guardia";
import { RondasGuardia } from "./rondas-guardia";

const ronda = (extra: Partial<RondaGuardia> = {}): RondaGuardia => ({
  id: "r1",
  programadaInicio: "2026-10-21T11:00:00.000Z",
  ventanaFin: "2026-10-21T11:35:00.000Z",
  estado: "pendiente",
  sincronizadaTarde: false,
  planNombre: "Perimetral",
  ordenObligatorio: false,
  puntos: [
    { id: "a", nombre: "Portón", orden: 1, escaneado: true },
    { id: "b", nombre: "Depósito", orden: 2, escaneado: false },
    { id: "c", nombre: "Techo", orden: 3, escaneado: false },
  ],
  ...extra,
});

const DENTRO = "2026-10-21T11:10:00.000Z";
const FUERA = "2026-10-21T14:00:00.000Z";

describe("RondasGuardia", () => {
  it("muestra un estado vacio explicito", () => {
    render(<RondasGuardia rondas={[]} ahora={DENTRO} />);
    expect(screen.getByText(/no hay rondas para hoy/i)).toBeInTheDocument();
  });

  it("muestra hora local, nombre, progreso y enlace a la ronda", () => {
    render(<RondasGuardia rondas={[ronda()]} ahora={DENTRO} />);
    const enlace = screen.getByRole("link", { name: /perimetral/i });
    expect(enlace).toHaveAttribute("href", "/guardia/rondas/r1");
    expect(within(enlace).getByText("08:00")).toBeInTheDocument();
    expect(within(enlace).getByText(/1 de 3 puntos/)).toBeInTheDocument();
    expect(within(enlace).getByText("Hasta las 08:35")).toBeInTheDocument();
  });

  it("marca como abierta ahora la ronda dentro de su ventana", () => {
    render(<RondasGuardia rondas={[ronda()]} ahora={DENTRO} />);
    expect(screen.getByText("Abierta ahora")).toBeInTheDocument();
  });

  it("no marca abierta una ronda ya cerrada ni una futura", () => {
    render(
      <RondasGuardia
        rondas={[
          ronda({ id: "r1", estado: "vencida" }),
          ronda({
            id: "r2",
            programadaInicio: "2026-10-21T20:00:00.000Z",
            ventanaFin: "2026-10-21T20:35:00.000Z",
          }),
        ]}
        ahora={FUERA}
      />,
    );
    expect(screen.queryByText("Abierta ahora")).not.toBeInTheDocument();
  });

  it("no marca abierta una ronda completa aunque este dentro de la ventana", () => {
    render(
      <RondasGuardia rondas={[ronda({ estado: "completa" })]} ahora={DENTRO} />,
    );
    expect(screen.queryByText("Abierta ahora")).not.toBeInTheDocument();
    expect(screen.getByText("Completa")).toBeInTheDocument();
  });

  it.each([
    ["pendiente", "Pendiente"],
    ["en_curso", "En curso"],
    ["completa", "Completa"],
    ["incompleta", "Incompleta"],
    ["vencida", "Vencida"],
  ] as const)("muestra el estado %s", (estado, texto) => {
    render(<RondasGuardia rondas={[ronda({ estado })]} ahora={FUERA} />);
    expect(screen.getByText(texto)).toBeInTheDocument();
  });

  it("indica sincronizada tarde", () => {
    render(
      <RondasGuardia
        rondas={[ronda({ estado: "completa", sincronizadaTarde: true })]}
        ahora={FUERA}
      />,
    );
    expect(screen.getByText("Sincronizada tarde")).toBeInTheDocument();
  });

  it("la barra de progreso expone valor y maximo", () => {
    render(<RondasGuardia rondas={[ronda()]} ahora={DENTRO} />);
    const barra = screen.getByRole("progressbar");
    expect(barra).toHaveAttribute("aria-valuenow", "1");
    expect(barra).toHaveAttribute("aria-valuemax", "3");
  });

  it("la ronda sigue abierta exactamente al cierre de la ventana", () => {
    render(
      <RondasGuardia rondas={[ronda()]} ahora="2026-10-21T11:35:00.000Z" />,
    );
    expect(screen.getByText("Abierta ahora")).toBeInTheDocument();
  });

  it("el ancho de la barra es proporcional a los puntos escaneados", () => {
    render(<RondasGuardia rondas={[ronda()]} ahora={DENTRO} />);
    const barra = screen.getByRole("progressbar").firstElementChild!;
    expect(parseFloat((barra as HTMLElement).style.width)).toBeCloseTo(
      33.33,
      1,
    );
  });

  it("usa la zona horaria indicada", () => {
    render(<RondasGuardia rondas={[ronda()]} ahora={DENTRO} tz="UTC" />);
    expect(screen.getByText("11:00")).toBeInTheDocument();
  });
});
