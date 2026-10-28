import { describe, expect, it } from "vitest";

import {
  ETIQUETA_ESTADO,
  formatearDuracion,
  formatearPorcentaje,
  resumenFotos,
} from "./formato";

describe("formatearDuracion", () => {
  it.each([
    [0, "0 min"],
    [1, "1 min"],
    [45, "45 min"],
    [59, "59 min"],
    [60, "1 h"],
    [65, "1 h 05 min"],
    [510, "8 h 30 min"],
    [480, "8 h"],
    [1500, "25 h"],
    [1505, "25 h 05 min"],
  ])("%i min -> %s", (min, esperado) => {
    expect(formatearDuracion(min)).toBe(esperado);
  });
});

describe("formatearPorcentaje", () => {
  it("entero sin decimales y con coma decimal (es-AR)", () => {
    expect(formatearPorcentaje(75)).toBe("75 %");
    expect(formatearPorcentaje(0)).toBe("0 %");
    expect(formatearPorcentaje(100)).toBe("100 %");
    expect(formatearPorcentaje(33.3)).toBe("33,3 %");
    expect(formatearPorcentaje(33.33)).toBe("33,3 %"); // un decimal como maximo
  });

  it("null = no aplica", () => {
    expect(formatearPorcentaje(null)).toBe("Sin rondas cerradas");
  });
});

describe("ETIQUETA_ESTADO", () => {
  it("etiqueta legible por estado", () => {
    expect(ETIQUETA_ESTADO).toEqual({
      pendiente: "Pendiente",
      en_curso: "En curso",
      completa: "Completa",
      incompleta: "Incompleta",
      vencida: "Vencida",
    });
  });
});

describe("resumenFotos", () => {
  it("sin fotos", () => {
    expect(resumenFotos(0, 0)).toBe("Sin fotos");
  });
  it("singular y plural", () => {
    expect(resumenFotos(1, 0)).toBe("1 foto");
    expect(resumenFotos(3, 0)).toBe("3 fotos");
  });
  it("con pendientes de subir", () => {
    expect(resumenFotos(2, 1)).toBe("2 fotos (1 pendiente de subir)");
    expect(resumenFotos(0, 2)).toBe("Sin fotos (2 pendientes de subir)");
  });
});
