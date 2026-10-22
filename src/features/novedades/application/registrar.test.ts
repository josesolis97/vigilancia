import { describe, expect, it, vi } from "vitest";

import {
  SinTurnoError,
  UbicacionError,
} from "@/features/fichaje/application/ubicacion-port";

import type { SubidorAdjuntos } from "../infrastructure/subidor-adjuntos";
import {
  enviarNovedad,
  leerPosicionParaNovedad,
  motivoDeErrorNovedad,
  reintentarFotos,
  type DatosNovedadEnvio,
  type RegistrarNovedad,
} from "./registrar";

const datos: DatosNovedadEnvio = {
  id: "nov-1",
  objetivoId: "obj",
  tipoId: "tipo",
  texto: "Algo pasó",
  dispositivoEn: "2026-10-22T12:00:00.000Z",
  posicion: { lat: -34.6, lng: -58.4, precisionM: 12 },
};
const foto = (n: number) => new Blob([`f${n}`], { type: "image/jpeg" });

const registrarOk: RegistrarNovedad = vi.fn(async () => ({
  ok: true as const,
  novedadId: "nov-1",
  empresaId: "emp",
}));

function subidor(resultados: ("ok" | "reintentable" | "rechazada")[]) {
  let i = 0;
  const subir = vi.fn(async () => {
    const r = resultados[i++] ?? "ok";
    return r === "ok"
      ? { ok: true as const }
      : { ok: false as const, motivo: r };
  });
  return { s: { subir } satisfies SubidorAdjuntos, subir };
}

describe("enviarNovedad", () => {
  it("registra la novedad declarando las fotos y luego sube cada una", async () => {
    const registrar = vi.fn(registrarOk);
    const { s, subir } = subidor([]);
    const r = await enviarNovedad({
      datos,
      fotos: [foto(1), foto(2)],
      registrar,
      subidor: s,
      nuevoId: (() => {
        let n = 0;
        return () => `adj-${++n}`;
      })(),
    });
    expect(registrar).toHaveBeenCalledWith({ ...datos, adjuntosDeclarados: 2 });
    expect(subir).toHaveBeenCalledTimes(2);
    expect(subir).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        empresaId: "emp",
        novedadId: "nov-1",
        adjuntoId: "adj-1",
      }),
    );
    expect(subir).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ adjuntoId: "adj-2" }),
    );
    expect(r).toEqual({
      ok: true,
      novedadId: "nov-1",
      empresaId: "emp",
      pendientes: [],
    });
  });

  it("sin fotos no toca el subidor", async () => {
    const { s, subir } = subidor([]);
    const r = await enviarNovedad({
      datos,
      fotos: [],
      registrar: registrarOk,
      subidor: s,
    });
    expect(subir).not.toHaveBeenCalled();
    expect(r).toMatchObject({ ok: true, pendientes: [] });
  });

  it("si el registro falla NO sube ninguna foto y devuelve el motivo", async () => {
    const registrar: RegistrarNovedad = async () => ({
      ok: false,
      motivo: "sin_turno_abierto",
    });
    const { s, subir } = subidor([]);
    const r = await enviarNovedad({
      datos,
      fotos: [foto(1)],
      registrar,
      subidor: s,
    });
    expect(r).toEqual({ ok: false, motivo: "sin_turno_abierto" });
    expect(subir).not.toHaveBeenCalled();
  });

  it("una foto que falla no frena las demas y queda pendiente con su mismo UUID", async () => {
    const { s, subir } = subidor(["ok", "reintentable", "ok"]);
    const r = await enviarNovedad({
      datos,
      fotos: [foto(1), foto(2), foto(3)],
      registrar: registrarOk,
      subidor: s,
      nuevoId: (() => {
        let n = 0;
        return () => `adj-${++n}`;
      })(),
    });
    expect(subir).toHaveBeenCalledTimes(3);
    expect(r).toMatchObject({ ok: true });
    if (r.ok) {
      expect(r.pendientes).toHaveLength(1);
      expect(r.pendientes[0]).toMatchObject({
        adjuntoId: "adj-2",
        motivo: "reintentable",
      });
      expect(r.pendientes[0].foto).toBeInstanceOf(Blob);
    }
  });

  it("reintentarFotos reenvia solo las pendientes con el mismo UUID", async () => {
    const pendientes = [
      { adjuntoId: "adj-2", foto: foto(2), motivo: "reintentable" as const },
      { adjuntoId: "adj-5", foto: foto(5), motivo: "rechazada" as const },
    ];
    const { s, subir } = subidor(["ok", "rechazada"]);
    const resto = await reintentarFotos({
      empresaId: "emp",
      novedadId: "nov-1",
      pendientes,
      subidor: s,
    });
    expect(subir).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ adjuntoId: "adj-2" }),
    );
    expect(resto).toEqual([
      { adjuntoId: "adj-5", foto: pendientes[1].foto, motivo: "rechazada" },
    ]);
  });
});

describe("leerPosicionParaNovedad (GPS opcional, solo en turno)", () => {
  it("devuelve la posicion puntual si hay turno", async () => {
    const enTurno = vi.fn(async () => ({ lat: 1, lng: 2, precisionM: 3 }));
    expect(await leerPosicionParaNovedad({ enTurno })).toEqual({
      lat: 1,
      lng: 2,
      precisionM: 3,
    });
  });

  it("sin turno devuelve null (el gate no deja tocar el GPS)", async () => {
    const enTurno = vi.fn(async () => {
      throw new SinTurnoError();
    });
    expect(await leerPosicionParaNovedad({ enTurno })).toBeNull();
  });

  it.each(["permiso_denegado", "no_disponible", "timeout"] as const)(
    "si la ubicacion falla (%s) la novedad sigue sin ubicacion",
    async (codigo) => {
      const enTurno = vi.fn(async () => {
        throw new UbicacionError(codigo);
      });
      expect(await leerPosicionParaNovedad({ enTurno })).toBeNull();
    },
  );
});

describe("motivoDeErrorNovedad", () => {
  it.each([
    ["sin_turno_abierto", "sin_turno_abierto"],
    ["objetivo_distinto", "objetivo_distinto"],
    ["tipo_inactivo", "tipo_inactivo"],
    ["tipo_invalido", "tipo_invalido"],
    ["foto_requerida", "foto_requerida"],
    ["texto_requerido", "texto_requerido"],
    ["texto_demasiado_largo", "texto_demasiado_largo"],
    ["ya_corregida", "ya_corregida"],
    ["solo un guardia puede registrar novedades", "no_autorizado"],
    ["objetivo no accesible", "no_autorizado"],
    ["novedad no accesible", "no_autorizado"],
    ["cualquier otra cosa", "error"],
    ["", "error"],
  ])("%j -> %s", (mensaje, esperado) => {
    expect(motivoDeErrorNovedad(mensaje)).toBe(esperado);
  });
});
