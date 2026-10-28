import { describe, expect, it } from "vitest";

import { validarNovedad } from "./validar-novedad";

const tipos = [
  { id: "t1", nombre: "Ronda", activo: true, requiere_foto: false },
  { id: "t2", nombre: "Robo", activo: true, requiere_foto: true },
  { id: "t3", nombre: "Viejo", activo: false, requiere_foto: false },
];

const base = { tipoId: "t1", texto: "Todo en orden", fotos: 0 };

describe("validarNovedad", () => {
  it("acepta una novedad completa y recorta el texto", () => {
    expect(validarNovedad({ ...base, texto: "  hola  " }, tipos)).toEqual({
      ok: true,
      valor: { tipoId: "t1", texto: "hola", fotos: 0 },
    });
  });

  it("exige elegir un tipo", () => {
    expect(validarNovedad({ ...base, tipoId: "" }, tipos)).toEqual({
      ok: false,
      errores: { tipo: "Elegí el tipo de novedad." },
    });
  });

  it("rechaza un tipo inexistente o inactivo", () => {
    for (const tipoId of ["nope", "t3"]) {
      expect(validarNovedad({ ...base, tipoId }, tipos)).toMatchObject({
        ok: false,
        errores: { tipo: "Elegí el tipo de novedad." },
      });
    }
  });

  it("exige texto", () => {
    expect(validarNovedad({ ...base, texto: "   " }, tipos)).toMatchObject({
      ok: false,
      errores: { texto: "Contá qué pasó." },
    });
  });

  it("limita el texto a 2000: 2000 entra, 2001 no", () => {
    expect(validarNovedad({ ...base, texto: "x".repeat(2000) }, tipos).ok).toBe(
      true,
    );
    expect(
      validarNovedad({ ...base, texto: "x".repeat(2001) }, tipos),
    ).toMatchObject({
      ok: false,
      errores: { texto: "El texto admite hasta 2000 caracteres." },
    });
  });

  it("si el tipo requiere foto, exige al menos una", () => {
    expect(
      validarNovedad({ ...base, tipoId: "t2", fotos: 0 }, tipos),
    ).toMatchObject({
      ok: false,
      errores: { fotos: "Este tipo de novedad exige al menos una foto." },
    });
    expect(validarNovedad({ ...base, tipoId: "t2", fotos: 1 }, tipos).ok).toBe(
      true,
    );
  });

  it("limita a 10 fotos: 10 entra, 11 no", () => {
    expect(validarNovedad({ ...base, fotos: 10 }, tipos).ok).toBe(true);
    expect(validarNovedad({ ...base, fotos: 11 }, tipos)).toMatchObject({
      ok: false,
      errores: { fotos: "Podés adjuntar hasta 10 fotos." },
    });
  });

  it("acumula errores", () => {
    const r = validarNovedad({ tipoId: "", texto: "", fotos: 11 }, tipos);
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(Object.keys(r.errores).sort()).toEqual(["fotos", "texto", "tipo"]);
  });
});

import { validarCorreccion } from "./validar-novedad";

describe("validarCorreccion", () => {
  it("acepta tipo y texto y recorta", () => {
    expect(validarCorreccion({ tipoId: "t1", texto: " ok " })).toEqual({
      ok: true,
      valor: { tipoId: "t1", texto: "ok" },
    });
  });

  it("exige tipo y texto", () => {
    expect(validarCorreccion({ tipoId: "", texto: "" })).toEqual({
      ok: false,
      errores: { tipo: "Elegí el tipo de novedad.", texto: "Contá qué pasó." },
    });
  });

  it("2000 entra y 2001 no", () => {
    expect(validarCorreccion({ tipoId: "t", texto: "x".repeat(2000) }).ok).toBe(
      true,
    );
    expect(validarCorreccion({ tipoId: "t", texto: "x".repeat(2001) }).ok).toBe(
      false,
    );
  });
});
