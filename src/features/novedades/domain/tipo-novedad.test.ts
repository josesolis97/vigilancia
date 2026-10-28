import { describe, expect, it } from "vitest";

import {
  ETIQUETA_GRAVEDAD,
  GRAVEDADES,
  tiposSeleccionables,
  validarTipoNovedad,
} from "./tipo-novedad";

describe("validarTipoNovedad", () => {
  it("acepta datos validos y normaliza el nombre", () => {
    expect(
      validarTipoNovedad({
        nombre: "  Portón abierto ",
        gravedad: "alta",
        requiere_foto: "on",
      }),
    ).toEqual({
      ok: true,
      valor: {
        nombre: "Portón abierto",
        gravedad: "alta",
        requiere_foto: true,
      },
    });
  });

  it("requiere_foto es false si el checkbox no viene", () => {
    const r = validarTipoNovedad({ nombre: "Ronda normal", gravedad: "info" });
    expect(r).toMatchObject({ ok: true, valor: { requiere_foto: false } });
  });

  it("rechaza nombre vacio o solo espacios", () => {
    expect(validarTipoNovedad({ nombre: "   ", gravedad: "info" })).toEqual({
      ok: false,
      errores: { nombre: "El nombre es obligatorio." },
    });
  });

  it("rechaza nombre de mas de 80 caracteres y acepta justo 80", () => {
    const largo = validarTipoNovedad({
      nombre: "x".repeat(81),
      gravedad: "info",
    });
    expect(largo).toMatchObject({
      ok: false,
      errores: { nombre: "El nombre admite hasta 80 caracteres." },
    });
    expect(
      validarTipoNovedad({ nombre: "x".repeat(80), gravedad: "info" }).ok,
    ).toBe(true);
  });

  it("rechaza gravedad fuera del enum o ausente", () => {
    expect(validarTipoNovedad({ nombre: "A", gravedad: "extrema" })).toEqual({
      ok: false,
      errores: { gravedad: "Elegí una gravedad." },
    });
    expect(validarTipoNovedad({ nombre: "A" })).toMatchObject({
      ok: false,
      errores: { gravedad: "Elegí una gravedad." },
    });
  });

  it("acumula errores de nombre y gravedad", () => {
    const r = validarTipoNovedad({ nombre: "", gravedad: "x" });
    expect(r).toMatchObject({ ok: false });
    if (!r.ok)
      expect(Object.keys(r.errores).sort()).toEqual(["gravedad", "nombre"]);
  });
});

describe("gravedades", () => {
  it("van de menor a mayor y todas tienen etiqueta en espanol", () => {
    expect(GRAVEDADES).toEqual(["info", "media", "alta", "critica"]);
    expect(GRAVEDADES.map((g) => ETIQUETA_GRAVEDAD[g])).toEqual([
      "Informativa",
      "Media",
      "Alta",
      "Crítica",
    ]);
  });
});

describe("tiposSeleccionables (selector del guardia)", () => {
  const tipos = [
    { id: "1", nombre: "Zeta", activo: true },
    { id: "2", nombre: "Viejo", activo: false },
    { id: "3", nombre: "alfa", activo: true },
  ];

  it("oculta los inactivos y ordena por nombre sin distinguir mayusculas", () => {
    expect(tiposSeleccionables(tipos).map((t) => t.id)).toEqual(["3", "1"]);
  });

  it("no muta la lista original (el historial sigue viendo los inactivos)", () => {
    tiposSeleccionables(tipos);
    expect(tipos.map((t) => t.id)).toEqual(["1", "2", "3"]);
  });
});
