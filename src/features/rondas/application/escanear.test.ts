import { describe, expect, it, vi } from "vitest";

import {
  SinTurnoError,
  UbicacionError,
  crearUbicacionConGate,
  type UbicacionPort,
} from "@/features/fichaje/application/ubicacion-port";
import {
  leerPosicionParaEscaneo,
  motivoDeErrorEscaneo,
  resultadoDeFila,
} from "./escanear";

const POS = { lat: -34.6, lng: -58.4, precisionM: 12 };

function puerto(impl?: () => Promise<typeof POS>) {
  const posicionPuntual = vi.fn(impl ?? (async () => POS));
  return { puerto: { posicionPuntual } as UbicacionPort, posicionPuntual };
}

describe("leerPosicionParaEscaneo (GPS solo con turno abierto)", () => {
  it("sin turno no toca el puerto de ubicacion", async () => {
    const { puerto: p, posicionPuntual } = puerto();
    const r = await leerPosicionParaEscaneo(
      crearUbicacionConGate(p, () => false),
    );
    expect(r).toEqual({ estado: "sin_turno" });
    expect(posicionPuntual).not.toHaveBeenCalled();
  });

  it("con turno hace UNA lectura puntual", async () => {
    const { puerto: p, posicionPuntual } = puerto();
    const r = await leerPosicionParaEscaneo(
      crearUbicacionConGate(p, () => true),
    );
    expect(r).toEqual({ estado: "ok", posicion: POS });
    expect(posicionPuntual).toHaveBeenCalledTimes(1);
  });

  it.each(["permiso_denegado", "no_disponible", "timeout"] as const)(
    "error de ubicacion %s no devuelve posicion",
    async (codigo) => {
      const { puerto: p } = puerto(async () => {
        throw new UbicacionError(codigo);
      });
      const r = await leerPosicionParaEscaneo(
        crearUbicacionConGate(p, () => true),
      );
      expect(r).toEqual({ estado: "error_ubicacion", codigo });
    },
  );

  it("un error desconocido se informa como no_disponible", async () => {
    const { puerto: p } = puerto(async () => {
      throw new Error("raro");
    });
    const r = await leerPosicionParaEscaneo(
      crearUbicacionConGate(p, () => true),
    );
    expect(r).toEqual({ estado: "error_ubicacion", codigo: "no_disponible" });
  });

  it("propaga SinTurnoError solo como estado sin_turno", async () => {
    const r = await leerPosicionParaEscaneo({
      enTurno: async () => {
        throw new SinTurnoError();
      },
    });
    expect(r).toEqual({ estado: "sin_turno" });
  });
});

describe("motivoDeErrorEscaneo", () => {
  it.each([
    ["ubicacion_requerida", "ubicacion_requerida"],
    ["solo un guardia puede escanear", "no_autorizado"],
    ["escaneo no accesible", "no_autorizado"],
    ["boom", "error"],
  ])("%s -> %s", (mensaje, esperado) => {
    expect(motivoDeErrorEscaneo(mensaje)).toBe(esperado);
  });
});

describe("resultadoDeFila", () => {
  it("mapea la fila de la RPC a un resultado de dominio", () => {
    expect(
      resultadoDeFila(
        {
          valido: false,
          motivos: ["fuera_de_radio"],
          distancia_m: 47.2,
          reloj_sospechoso: true,
          ronda_ejecucion_id: "r1",
          punto_control_id: "p1",
        },
        { nombre: "Portón", radioM: 30 },
      ),
    ).toEqual({
      ok: true,
      valido: false,
      motivos: ["fuera_de_radio"],
      distanciaM: 47.2,
      relojSospechoso: true,
      rondaEjecucionId: "r1",
      puntoControlId: "p1",
      puntoNombre: "Portón",
      radioM: 30,
    });
  });

  it("sin datos del punto deja nombre y radio nulos", () => {
    const r = resultadoDeFila(
      {
        valido: false,
        motivos: ["token_desconocido"],
        distancia_m: null,
        reloj_sospechoso: false,
        ronda_ejecucion_id: null,
        punto_control_id: null,
      },
      null,
    );
    expect(r).toMatchObject({
      puntoNombre: null,
      radioM: null,
      distanciaM: null,
    });
  });
});
