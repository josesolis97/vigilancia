import { describe, expect, it, vi } from "vitest";

import {
  SinTurnoError,
  UbicacionError,
  crearUbicacionConGate,
  type PosicionFechada,
  type UbicacionPort,
  type UltimaPosicionPort,
} from "@/features/fichaje/application/ubicacion-port";
import {
  leerPosicionParaEscaneo,
  motivoDeErrorEscaneo,
  resultadoDeFila,
} from "./escanear";

const POS = { lat: -34.6, lng: -58.4, precisionM: 12 };
const AHORA = new Date("2026-10-27T12:00:00.000Z");
const haceMin = (m: number) =>
  new Date(AHORA.getTime() - m * 60_000).toISOString();

function puerto(impl?: () => Promise<typeof POS>) {
  const posicionPuntual = vi.fn(impl ?? (async () => POS));
  return { puerto: { posicionPuntual } as UbicacionPort, posicionPuntual };
}

function memoria(inicial: PosicionFechada | null = null) {
  let valor = inicial;
  const guardar = vi.fn((p: PosicionFechada) => {
    valor = p;
  });
  return { leer: () => valor, guardar } satisfies UltimaPosicionPort;
}

const opciones = (ultima = memoria()) => ({
  precisionMaxM: 50,
  ultima,
  ahora: AHORA,
});

const SIN_GPS = {
  origenUbicacion: "sin_gps",
  lat: null,
  lng: null,
  precisionM: null,
  ubicacionEn: null,
};

describe("leerPosicionParaEscaneo (GPS solo con turno abierto)", () => {
  it("sin turno no toca el puerto de ubicacion", async () => {
    const { puerto: p, posicionPuntual } = puerto();
    const r = await leerPosicionParaEscaneo(
      crearUbicacionConGate(p, () => false),
      opciones(),
    );
    expect(r).toEqual({ estado: "sin_turno" });
    expect(posicionPuntual).not.toHaveBeenCalled();
  });

  it("con turno hace UNA lectura puntual y la recuerda", async () => {
    const { puerto: p, posicionPuntual } = puerto();
    const ultima = memoria();
    const r = await leerPosicionParaEscaneo(
      crearUbicacionConGate(p, () => true),
      opciones(ultima),
    );
    expect(r).toEqual({
      estado: "ok",
      ubicacion: { origenUbicacion: "actual", ...POS, ubicacionEn: null },
    });
    expect(posicionPuntual).toHaveBeenCalledTimes(1);
    expect(ultima.guardar).toHaveBeenCalledWith({
      ...POS,
      en: AHORA.toISOString(),
    });
  });

  it.each(["permiso_denegado", "no_disponible", "timeout"] as const)(
    "error %s sin posicion previa: sin_gps (no bloquea el escaneo)",
    async (codigo) => {
      const { puerto: p } = puerto(async () => {
        throw new UbicacionError(codigo);
      });
      const r = await leerPosicionParaEscaneo(
        crearUbicacionConGate(p, () => true),
        opciones(),
      );
      expect(r).toEqual({ estado: "ok", codigo, ubicacion: SIN_GPS });
    },
  );

  it("un error desconocido se informa como no_disponible", async () => {
    const { puerto: p } = puerto(async () => {
      throw new Error("raro");
    });
    const r = await leerPosicionParaEscaneo(
      crearUbicacionConGate(p, () => true),
      opciones(),
    );
    expect(r).toEqual({
      estado: "ok",
      codigo: "no_disponible",
      ubicacion: SIN_GPS,
    });
  });

  it("sin GPS usa la ultima posicion precisa de hasta 20 min (previa)", async () => {
    const { puerto: p } = puerto(async () => {
      throw new UbicacionError("timeout");
    });
    const previa = { lat: -34.5, lng: -58.3, precisionM: 8, en: haceMin(20) };
    const r = await leerPosicionParaEscaneo(
      crearUbicacionConGate(p, () => true),
      opciones(memoria(previa)),
    );
    expect(r).toEqual({
      estado: "ok",
      codigo: "timeout",
      ubicacion: {
        origenUbicacion: "previa",
        lat: -34.5,
        lng: -58.3,
        precisionM: 8,
        ubicacionEn: previa.en,
      },
    });
  });

  it("una posicion previa de mas de 20 min no se usa", async () => {
    const { puerto: p } = puerto(async () => {
      throw new UbicacionError("timeout");
    });
    const previa = { ...POS, en: haceMin(21) };
    const r = await leerPosicionParaEscaneo(
      crearUbicacionConGate(p, () => true),
      opciones(memoria(previa)),
    );
    expect(r).toMatchObject({ estado: "ok", ubicacion: SIN_GPS });
  });

  it("una posicion previa imprecisa o del futuro no se usa", async () => {
    const { puerto: p } = puerto(async () => {
      throw new UbicacionError("timeout");
    });
    for (const previa of [
      { ...POS, precisionM: 80, en: haceMin(5) },
      { ...POS, en: haceMin(-5) },
    ]) {
      const r = await leerPosicionParaEscaneo(
        crearUbicacionConGate(p, () => true),
        opciones(memoria(previa)),
      );
      expect(r).toMatchObject({ estado: "ok", ubicacion: SIN_GPS });
    }
  });

  it("lectura imprecisa: prefiere la previa precisa y no la pisa", async () => {
    const imprecisa = { ...POS, precisionM: 900 };
    const { puerto: p } = puerto(async () => imprecisa);
    const previa = { lat: -34.5, lng: -58.3, precisionM: 8, en: haceMin(3) };
    const ultima = memoria(previa);
    const r = await leerPosicionParaEscaneo(
      crearUbicacionConGate(p, () => true),
      opciones(ultima),
    );
    expect(r).toMatchObject({
      estado: "ok",
      ubicacion: { origenUbicacion: "previa", ubicacionEn: previa.en },
    });
    expect(ultima.guardar).not.toHaveBeenCalled();
  });

  it("lectura imprecisa sin previa: manda la actual (el servidor decide)", async () => {
    const imprecisa = { ...POS, precisionM: 900 };
    const { puerto: p } = puerto(async () => imprecisa);
    const r = await leerPosicionParaEscaneo(
      crearUbicacionConGate(p, () => true),
      opciones(),
    );
    expect(r).toEqual({
      estado: "ok",
      ubicacion: { origenUbicacion: "actual", ...imprecisa, ubicacionEn: null },
    });
  });

  it("propaga SinTurnoError solo como estado sin_turno", async () => {
    const r = await leerPosicionParaEscaneo(
      {
        enTurno: async () => {
          throw new SinTurnoError();
        },
      },
      opciones(),
    );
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
