import { describe, expect, it } from "vitest";

import {
  CALIDAD_JPEG,
  esImagenAceptada,
  escalarA,
  LADO_MAX_PX,
  MAX_BYTES,
  MAX_FOTOS,
} from "./foto";

describe("constantes", () => {
  it("coinciden con el contrato del servidor y del diseno", () => {
    expect(LADO_MAX_PX).toBe(1600);
    expect(CALIDAD_JPEG).toBe(0.7);
    expect(MAX_FOTOS).toBe(10);
    expect(MAX_BYTES).toBe(10 * 1024 * 1024);
  });
});

describe("escalarA", () => {
  it("no agranda imagenes que ya entran", () => {
    expect(escalarA(800, 600)).toEqual({ ancho: 800, alto: 600 });
    expect(escalarA(1600, 1600)).toEqual({ ancho: 1600, alto: 1600 });
  });

  it("limita el lado mayor a 1600 conservando la proporcion (apaisada)", () => {
    expect(escalarA(4000, 3000)).toEqual({ ancho: 1600, alto: 1200 });
  });

  it("limita el lado mayor a 1600 conservando la proporcion (vertical)", () => {
    expect(escalarA(3000, 4000)).toEqual({ ancho: 1200, alto: 1600 });
  });

  it("1601 px ya se reduce", () => {
    expect(escalarA(1601, 1000)).toEqual({ ancho: 1600, alto: 999 });
  });

  it("redondea y nunca baja de 1 px", () => {
    expect(escalarA(10000, 1)).toEqual({ ancho: 1600, alto: 1 });
  });

  it("el redondeo es al entero mas cercano (no se trunca)", () => {
    expect(escalarA(1001, 3000)).toEqual({ ancho: 534, alto: 1600 });
  });

  it("el lado menor nunca baja de 1 px", () => {
    expect(escalarA(1, 10000)).toEqual({ ancho: 1, alto: 1600 });
  });

  it("acepta otro maximo", () => {
    expect(escalarA(2000, 1000, 1000)).toEqual({ ancho: 1000, alto: 500 });
  });
});

describe("esImagenAceptada", () => {
  it.each(["image/jpeg", "image/png", "image/webp"])("acepta %s", (t) => {
    expect(esImagenAceptada(t)).toBe(true);
  });
  it.each(["application/pdf", "image/gif", "image/svg+xml", "", "text/html"])(
    "rechaza %j",
    (t) => {
      expect(esImagenAceptada(t)).toBe(false);
    },
  );
});
