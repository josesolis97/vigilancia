import { describe, expect, it } from "vitest";

import {
  validarObjetivo,
  validarPunto,
  type ResultadoValidacion,
} from "./validaciones";

function errores(r: ResultadoValidacion<unknown>): string[] {
  return r.ok ? [] : Object.keys(r.errores);
}

describe("validarPunto (R2.2)", () => {
  const base = { nombre: "Porton", lat: "-34.6", lng: "-58.4" };

  it("acepta un punto valido y aplica radio_m por defecto 30", () => {
    const r = validarPunto(base);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.valor).toMatchObject({
        nombre: "Porton",
        lat: -34.6,
        lng: -58.4,
        radio_m: 30,
      });
    }
  });

  it("acepta coma decimal (teclado del telefono en espanol)", () => {
    const r = validarPunto({ ...base, lat: "-34,6037", lng: " -58,3816 " });
    expect(r.ok && r.valor).toMatchObject({ lat: -34.6037, lng: -58.3816 });
  });

  it("interior solo si se marca la casilla", () => {
    const sin = validarPunto(base);
    const con = validarPunto({ ...base, interior: "on" });
    expect(sin.ok && sin.valor.interior).toBe(false);
    expect(con.ok && con.valor.interior).toBe(true);
  });

  it.each([
    ["lat", { ...base, lat: "90.0001" }],
    ["lat", { ...base, lat: "-91" }],
    ["lng", { ...base, lng: "180.5" }],
    ["lng", { ...base, lng: "-181" }],
    ["lat", { ...base, lat: "abc" }],
    ["lng", { ...base, lng: "" }],
    ["radio_m", { ...base, radio_m: "0" }],
    ["radio_m", { ...base, radio_m: "-5" }],
    ["radio_m", { ...base, radio_m: "12.5" }],
    ["nombre", { ...base, nombre: "   " }],
  ])("rechaza %s invalido", (campo, datos) => {
    expect(errores(validarPunto(datos))).toContain(campo);
  });

  it("acepta los limites exactos", () => {
    expect(validarPunto({ ...base, lat: "90", lng: "-180" }).ok).toBe(true);
    expect(
      validarPunto({ ...base, lat: "-90", lng: "180", radio_m: "1" }).ok,
    ).toBe(true);
  });
});

describe("validarObjetivo (R2.1)", () => {
  it("lat/lng son opcionales pero van juntos", () => {
    expect(validarObjetivo({ nombre: "Planta" }).ok).toBe(true);
    expect(errores(validarObjetivo({ nombre: "Planta", lat: "10" }))).toContain(
      "lng",
    );
    expect(errores(validarObjetivo({ nombre: "Planta", lng: "10" }))).toContain(
      "lat",
    );
  });

  it("valida rangos cuando hay coordenadas y nombre obligatorio", () => {
    expect(
      errores(validarObjetivo({ nombre: "P", lat: "100", lng: "0" })),
    ).toContain("lat");
    expect(errores(validarObjetivo({ nombre: "" }))).toContain("nombre");
    const r = validarObjetivo({
      nombre: " Planta ",
      direccion: " Calle 1 ",
      lat: "1",
      lng: "2",
    });
    expect(r.ok && r.valor).toMatchObject({
      nombre: "Planta",
      direccion: "Calle 1",
      lat: 1,
      lng: 2,
      radio_m: 100,
    });
  });
});
