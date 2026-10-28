import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { EventoTurno, TurnoPanel, VersionFichaje } from "../domain/panel";
import { ListaTurnos } from "./lista-turnos";

vi.mock("../application/acciones-panel", () => ({
  corregirFichajeAccion: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const TZ = "America/Argentina/Buenos_Aires";

function evento(
  p: Partial<EventoTurno> & Pick<EventoTurno, "id" | "tipo" | "instante">,
): EventoTurno {
  return {
    precisionM: 12,
    distanciaM: 35,
    radioM: 100,
    fueraDeZona: false,
    precisionBaja: false,
    corregido: false,
    original: null,
    versiones: [],
    ...p,
  };
}

function turno(p: Partial<TurnoPanel> = {}): TurnoPanel {
  return {
    clave: "t1",
    guardiaId: "g1",
    guardia: "Ana Guardia",
    objetivoId: "o1",
    objetivo: "Planta Norte",
    ingreso: evento({
      id: "i1",
      tipo: "ingreso",
      instante: "2026-10-23T11:00:00.000Z",
    }),
    egreso: evento({
      id: "e1",
      tipo: "egreso",
      instante: "2026-10-23T19:30:00.000Z",
    }),
    duracionMin: 510,
    estado: "cerrado",
    fueraDeZona: false,
    precisionBaja: false,
    corregido: false,
    ...p,
  };
}

describe("ListaTurnos", () => {
  it("estado vacio explicito", () => {
    render(<ListaTurnos turnos={[]} tz={TZ} />);
    expect(screen.getByText(/no hay fichajes/i)).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("muestra guardia, objetivo, ingreso, egreso (hora local de la empresa) y duracion", () => {
    render(<ListaTurnos turnos={[turno()]} tz={TZ} />);
    const fila = within(screen.getByRole("row", { name: /Ana Guardia/ }));
    expect(fila.getByText("Planta Norte")).toBeInTheDocument();
    expect(fila.getByText("23/10/2026 08:00")).toBeInTheDocument();
    expect(fila.getByText("23/10/2026 16:30")).toBeInTheDocument();
    expect(fila.getByText("8 h 30 min")).toBeInTheDocument();
    expect(fila.getByText("Cerrado")).toBeInTheDocument();
  });

  it("muestra distancia y precision, nunca coordenadas", () => {
    const { container } = render(<ListaTurnos turnos={[turno()]} tz={TZ} />);
    expect(screen.getAllByText(/a 35 m del objetivo/i).length).toBeGreaterThan(
      0,
    );
    expect(screen.getAllByText(/precisión ±12 m/i).length).toBeGreaterThan(0);
    expect(container.textContent).not.toMatch(/-?\d+\.\d{4,}/);
  });

  it("sin coordenadas del objetivo no inventa una distancia", () => {
    render(
      <ListaTurnos
        turnos={[
          turno({
            ingreso: evento({
              id: "i1",
              tipo: "ingreso",
              instante: "2026-10-23T11:00:00.000Z",
              distanciaM: null,
              radioM: null,
            }),
          }),
        ]}
        tz={TZ}
      />,
    );
    expect(
      screen.getByText(/sin referencia de ubicación/i),
    ).toBeInTheDocument();
  });

  it("resalta el turno abierto y deja el egreso como pendiente", () => {
    render(
      <ListaTurnos
        turnos={[turno({ estado: "abierto", egreso: null, duracionMin: null })]}
        tz={TZ}
      />,
    );
    const fila = screen.getByRole("row", { name: /Ana Guardia/ });
    expect(within(fila).getByText("En turno")).toBeInTheDocument();
    expect(fila).toHaveAttribute("data-estado", "abierto");
    expect(within(fila).getByText(/sin egreso todavía/i)).toBeInTheDocument();
  });

  it("distingue sin egreso y sin ingreso", () => {
    render(
      <ListaTurnos
        turnos={[
          turno({
            clave: "a",
            guardia: "Beto",
            estado: "sin_egreso",
            egreso: null,
            duracionMin: null,
          }),
          turno({
            clave: "b",
            guardia: "Carla",
            estado: "sin_ingreso",
            ingreso: null,
            duracionMin: null,
          }),
        ]}
        tz={TZ}
      />,
    );
    expect(
      within(screen.getByRole("row", { name: /Beto/ })).getByText("Sin egreso"),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("row", { name: /Carla/ })).getByText(
        "Sin ingreso",
      ),
    ).toBeInTheDocument();
  });

  it("senala fuera de zona y precision baja con texto", () => {
    render(
      <ListaTurnos
        turnos={[
          turno({
            fueraDeZona: true,
            precisionBaja: true,
            ingreso: evento({
              id: "i1",
              tipo: "ingreso",
              instante: "2026-10-23T11:00:00.000Z",
              fueraDeZona: true,
              precisionBaja: true,
              distanciaM: 480,
            }),
          }),
        ]}
        tz={TZ}
      />,
    );
    const fila = within(screen.getByRole("row", { name: /Ana Guardia/ }));
    expect(fila.getAllByText("Fuera de zona").length).toBeGreaterThan(0);
    expect(fila.getAllByText("Precisión baja").length).toBeGreaterThan(0);
  });

  describe("correcciones", () => {
    const versiones: VersionFichaje[] = [
      {
        id: "o",
        tipo: "ingreso",
        instante: "2026-10-23T10:50:00.000Z",
        servidorEn: "2026-10-23T10:50:00.000Z",
        motivo: null,
        registradoPor: "Ana Guardia",
        esOriginal: true,
      },
      {
        id: "i1",
        tipo: "ingreso",
        instante: "2026-10-23T11:00:00.000Z",
        servidorEn: "2026-10-23T20:00:00.000Z",
        motivo: "Se corrigio el reloj",
        registradoPor: "Sup Uno",
        esOriginal: false,
      },
    ];
    const corregido = turno({
      corregido: true,
      ingreso: evento({
        id: "i1",
        tipo: "ingreso",
        instante: "2026-10-23T11:00:00.000Z",
        corregido: true,
        original: { tipo: "ingreso", instante: "2026-10-23T10:50:00.000Z" },
        versiones,
      }),
    });

    it("muestra el valor corregido junto al original", () => {
      render(<ListaTurnos turnos={[corregido]} tz={TZ} />);
      const fila = within(screen.getByRole("row", { name: /Ana Guardia/ }));
      expect(fila.getByText("Corregido")).toBeInTheDocument();
      expect(
        fila.getByText(/original: 23\/10\/2026 07:50/i),
      ).toBeInTheDocument();
    });

    it("el historial muestra la cadena con motivo y autor", async () => {
      render(<ListaTurnos turnos={[corregido]} tz={TZ} />);
      await userEvent.click(screen.getByText(/ver historial/i));
      const hist = screen.getByRole("list", { name: /historial/i });
      expect(within(hist).getByText(/original/i)).toBeInTheDocument();
      expect(
        within(hist).getByText(/Se corrigio el reloj/),
      ).toBeInTheDocument();
      expect(within(hist).getByText(/Sup Uno/)).toBeInTheDocument();
      expect(within(hist).getByText(/vigente/i)).toBeInTheDocument();
    });

    it("un evento sin correcciones no tiene historial", () => {
      render(<ListaTurnos turnos={[turno()]} tz={TZ} />);
      expect(screen.queryByText(/ver historial/i)).toBeNull();
    });
  });

  it("cada evento ofrece corregir y abre el dialogo con el motivo obligatorio", async () => {
    render(<ListaTurnos turnos={[turno()]} tz={TZ} />);
    const botones = screen.getAllByRole("button", { name: /corregir/i });
    expect(botones).toHaveLength(2);
    await userEvent.click(botones[0]);
    expect(
      await screen.findByRole("dialog", { name: /corregir ingreso/i }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/motivo de la corrección/i)).toBeRequired();
  });
});
