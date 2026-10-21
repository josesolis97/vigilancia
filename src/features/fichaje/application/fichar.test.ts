import { describe, expect, it } from "vitest";

import { leerPosicionParaFichaje, motivoDeError } from "./fichar";
import { UbicacionError } from "./ubicacion-port";

const lee = (precisionM: number) => ({
  paraFichaje: async () => ({ lat: 1, lng: 2, precisionM }),
});

describe("leerPosicionParaFichaje (R3.4)", () => {
  it("precision aceptable -> ok", async () => {
    expect(await leerPosicionParaFichaje(lee(50), 50)).toEqual({
      estado: "ok",
      posicion: { lat: 1, lng: 2, precisionM: 50 },
    });
  });

  it("precision peor que el maximo -> precision_baja con la posicion", async () => {
    expect(await leerPosicionParaFichaje(lee(120), 50)).toMatchObject({
      estado: "precision_baja",
      posicion: { precisionM: 120 },
    });
  });

  it("error de ubicacion -> error_ubicacion con su codigo (sin posicion)", async () => {
    const r = await leerPosicionParaFichaje(
      {
        paraFichaje: async () => {
          throw new UbicacionError("permiso_denegado");
        },
      },
      50,
    );
    expect(r).toEqual({
      estado: "error_ubicacion",
      codigo: "permiso_denegado",
    });
  });

  it("un error inesperado se informa como no_disponible", async () => {
    const r = await leerPosicionParaFichaje(
      {
        paraFichaje: async () => {
          throw new Error("boom");
        },
      },
      50,
    );
    expect(r).toEqual({ estado: "error_ubicacion", codigo: "no_disponible" });
  });
});

describe("motivoDeError", () => {
  it.each([
    ["turno_ya_abierto", "turno_ya_abierto"],
    ["sin_turno_abierto", "sin_turno_abierto"],
    ["objetivo_distinto", "objetivo_distinto"],
    ["objetivo no asignado o inactivo", "no_autorizado"],
    ["algo raro", "error"],
  ])("%s -> %s", (mensaje, motivo) => {
    expect(motivoDeError(mensaje)).toBe(motivo);
  });
});
