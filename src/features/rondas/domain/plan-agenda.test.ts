import { describe, expect, it } from "vitest";

import { aPlanAgenda, type FilaPlan } from "./plan-agenda";

const fila = (extra: Partial<FilaPlan> = {}): FilaPlan => ({
  frecuencia: "cada_n_horas",
  cada_n_horas: 3,
  hora_inicio: "08:00:00",
  hora_fin: "20:00:00",
  horarios: null,
  ventana_min: 30,
  tolerancia_min: 5,
  ...extra,
});

describe("aPlanAgenda", () => {
  it("mapea un plan cada N horas con su ventana activa", () => {
    expect(aPlanAgenda(fila())).toEqual({
      frecuencia: "cada_n_horas",
      cadaNHoras: 3,
      horaInicio: "08:00:00",
      horaFin: "20:00:00",
      ventanaMin: 30,
      toleranciaMin: 5,
    });
  });

  it("mapea un plan de horarios fijos", () => {
    expect(
      aPlanAgenda(
        fila({
          frecuencia: "horarios_fijos",
          cada_n_horas: null,
          hora_inicio: null,
          hora_fin: null,
          horarios: ["22:00:00", "02:00:00"],
        }),
      ),
    ).toEqual({
      frecuencia: "horarios_fijos",
      horarios: ["22:00:00", "02:00:00"],
      ventanaMin: 30,
      toleranciaMin: 5,
    });
  });
});
