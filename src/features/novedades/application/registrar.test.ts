import { describe, expect, it, vi } from "vitest";

import {
  SinTurnoError,
  UbicacionError,
} from "@/features/fichaje/application/ubicacion-port";

import { leerPosicionParaNovedad, motivoDeErrorNovedad } from "./registrar";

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
