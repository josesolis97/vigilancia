import { describe, expect, it } from "vitest";

import fixtures from "../../../../tests/fixtures/validar-escaneo.json";
import { distanciaHaversineM } from "@/shared/geo/haversine";
import {
  validarEscaneo,
  type EntradaEscaneo,
  type MotivoInvalido,
} from "./validar-escaneo";

const INICIO = new Date("2026-01-10T12:00:00.000Z");
const min = (m: number) => new Date(INICIO.getTime() + m * 60_000);

const OBJ = "obj-o";
const OBJ_OTRO = "obj-otro";
const ids: Record<string, string> = {
  A: "pa",
  B: "pb",
  C: "pc",
  D: "pd",
  OTRO: "potro",
};
const PUNTOS_PLAN = [
  { puntoControlId: "pa", orden: 1 },
  { puntoControlId: "pb", orden: 2 },
  { puntoControlId: "pc", orden: 3 },
];

type Caso = (typeof fixtures.casos)[number];
type EscaneoFixture = {
  punto: string;
  norteM?: number;
  precisionM?: number;
  minDesdeInicio: number;
  origen?: "actual" | "previa" | "sin_gps";
  edadUbicacionMin?: number;
};

function ubicacionDe(
  e: EscaneoFixture,
  c: { lat: number; lng: number },
  dispositivoEn: Date,
): EntradaEscaneo["ubicacion"] {
  if (e.origen === "sin_gps") return { origen: "sin_gps" };
  const coords = {
    lat: c.lat + e.norteM! / fixtures.metrosPorGradoLat,
    lng: c.lng,
    precisionM: e.precisionM!,
  };
  return e.origen === "previa"
    ? {
        origen: "previa",
        ...coords,
        en: new Date(dispositivoEn.getTime() - e.edadUbicacionMin! * 60_000),
      }
    : coords;
}

function entradaDe(caso: Caso): EntradaEscaneo {
  const e = caso.escaneo as EscaneoFixture;
  const c = (fixtures.puntos as Record<string, { lat: number; lng: number }>)[
    e.punto
  ];
  const punto =
    e.punto === "DESCONOCIDO"
      ? null
      : {
          id: ids[e.punto],
          objetivoId: e.punto === "OTRO" ? OBJ_OTRO : OBJ,
          lat: c.lat,
          lng: c.lng,
          radioM: fixtures.radioM,
          interior: "interior" in caso && caso.interior === true,
        };
  const dispositivoEn = min(e.minDesdeInicio);
  const base = (fixtures.puntos as Record<string, { lat: number; lng: number }>)
    .A;
  return {
    punto,
    turnoObjetivoId: "sinTurno" in caso && caso.sinTurno ? null : OBJ,
    ejecucion: {
      objetivoId: OBJ,
      inicio: INICIO,
      ventanaFin: min(fixtures.ventanaMin + fixtures.toleranciaMin),
      ordenObligatorio: caso.ordenObligatorio,
      puntos: PUNTOS_PLAN,
    },
    puntosContados: ((caso as { previos?: string[] }).previos ?? []).map(
      (p) => ids[p],
    ),
    ubicacion: ubicacionDe(e, c ?? base, dispositivoEn),
    dispositivoEn,
    servidorEn: dispositivoEn,
    precisionMaxM: fixtures.precisionMaxM,
    umbralRelojMin: 10,
  };
}

describe("validarEscaneo con fixtures compartidas con SQL", () => {
  it.each(fixtures.casos)("$nombre", (caso) => {
    const r = validarEscaneo(entradaDe(caso));
    expect([...r.motivos].sort()).toEqual([...caso.esperado.motivos].sort());
    expect(r.valido).toBe(caso.esperado.valido);
    if (caso.esperado.distanciaM === null) expect(r.distanciaM).toBeNull();
    else expect(r.distanciaM).toBeCloseTo(caso.esperado.distanciaM, 1);
  });
});

function entradaBase(extra: Partial<EntradaEscaneo> = {}): EntradaEscaneo {
  return { ...entradaDe(fixtures.casos[0] as Caso), ...extra };
}

describe("validarEscaneo: bordes", () => {
  it("distancia exactamente igual al radio es valida (<=)", () => {
    const base = entradaBase();
    const ubicacion = { lat: 0.0003, lng: 0, precisionM: 5 };
    const d = distanciaHaversineM(
      { lat: 0, lng: 0 },
      { lat: ubicacion.lat, lng: ubicacion.lng },
    );
    const punto = { ...base.punto!, radioM: d };
    expect(validarEscaneo({ ...base, ubicacion, punto }).valido).toBe(true);
    const punto2 = { ...base.punto!, radioM: d - 0.001 };
    expect(
      validarEscaneo({ ...base, ubicacion, punto: punto2 }).motivos,
    ).toEqual(["fuera_de_radio"]);
  });

  it("sin ronda vigente (ejecucion null) es fuera_de_ventana", () => {
    const r = validarEscaneo(entradaBase({ ejecucion: null }));
    expect(r.valido).toBe(false);
    expect(r.motivos).toEqual(["fuera_de_ventana"]);
  });

  it("ejecucion de otro objetivo distinto al del punto es punto_ajeno", () => {
    const base = entradaBase();
    const r = validarEscaneo({
      ...base,
      ejecucion: { ...base.ejecucion!, objetivoId: "otro" },
    });
    expect(r.motivos).toEqual(["punto_ajeno"]);
  });

  it("token desconocido no evalua nada mas pero informa el reloj", () => {
    const base = entradaBase();
    const r = validarEscaneo({
      ...base,
      punto: null,
      turnoObjetivoId: null,
      servidorEn: min(60),
    });
    expect(r.motivos).toEqual(["token_desconocido"]);
    expect(r.relojSospechoso).toBe(true);
  });

  it("orden obligatorio exige el menor orden pendiente aunque el plan tenga huecos", () => {
    const base = entradaBase();
    const ejecucion = {
      ...base.ejecucion!,
      ordenObligatorio: true,
      puntos: [
        { puntoControlId: "pb", orden: 5 },
        { puntoControlId: "pa", orden: 2 },
        { puntoControlId: "pc", orden: 9 },
      ],
    };
    // A (orden 2) es el siguiente aunque no aparezca primero en el arreglo.
    expect(validarEscaneo({ ...base, ejecucion }).valido).toBe(true);
    const punto = { ...base.punto!, id: "pb" };
    expect(validarEscaneo({ ...base, ejecucion, punto }).motivos).toEqual([
      "orden_incorrecto",
    ]);
    // Con A ya contado, B pasa a ser el siguiente.
    expect(
      validarEscaneo({ ...base, ejecucion, punto, puntosContados: ["pa"] })
        .valido,
    ).toBe(true);
  });

  it("devuelve motivos sin repetir y nunca valido con motivos", () => {
    const r = validarEscaneo(
      entradaDe(
        fixtures.casos.find(
          (c) => c.nombre === "motivos multiples se acumulan",
        ) as Caso,
      ),
    );
    expect(new Set(r.motivos).size).toBe(r.motivos.length);
    expect(r.valido).toBe(r.motivos.length === 0);
  });
});

describe("validarEscaneo: reloj sospechoso (R4.7)", () => {
  const motivos = (r: { motivos: MotivoInvalido[] }) => r.motivos;

  it("no es sospechoso con desfasaje dentro del umbral (10 min exactos)", () => {
    const base = entradaBase();
    const r = validarEscaneo({
      ...base,
      servidorEn: new Date(base.dispositivoEn.getTime() + 10 * 60_000),
    });
    expect(r.relojSospechoso).toBe(false);
  });

  it("es sospechoso con dispositivo atrasado mas que el umbral", () => {
    const base = entradaBase();
    const r = validarEscaneo({
      ...base,
      servidorEn: new Date(base.dispositivoEn.getTime() + 10 * 60_000 + 1),
    });
    expect(r.relojSospechoso).toBe(true);
  });

  it("es sospechoso con dispositivo adelantado mas que el umbral", () => {
    const base = entradaBase();
    const r = validarEscaneo({
      ...base,
      servidorEn: new Date(base.dispositivoEn.getTime() - 10 * 60_000 - 1),
    });
    expect(r.relojSospechoso).toBe(true);
  });

  it("el reloj sospechoso es informativo: no invalida el escaneo", () => {
    const base = entradaBase();
    const r = validarEscaneo({
      ...base,
      servidorEn: new Date(base.dispositivoEn.getTime() + 3 * 3_600_000),
    });
    expect(r.relojSospechoso).toBe(true);
    expect(r.valido).toBe(true);
    expect(motivos(r)).toEqual([]);
  });
});

describe("validarEscaneo: reloj sospechoso con fixtures compartidas con SQL", () => {
  it.each(fixtures.reloj.casos)("$nombre", (caso) => {
    const base = entradaBase();
    const servidorEn = min(200);
    const r = validarEscaneo({
      ...base,
      servidorEn,
      umbralRelojMin: fixtures.reloj.umbralMin,
      dispositivoEn: new Date(
        servidorEn.getTime() - caso.dispositivoMinAntes * 60_000,
      ),
      enviadoEn:
        caso.enviadoMinAntes === null
          ? undefined
          : new Date(servidorEn.getTime() - caso.enviadoMinAntes * 60_000),
    });
    expect(r.relojSospechoso).toBe(caso.esperado);
  });
});

describe("validarEscaneo: reloj sospechoso con hora de envio (R4.7, escaneo offline)", () => {
  it("un escaneo sincronizado horas despues NO es sospechoso si el reloj coincide al enviar", () => {
    const base = entradaBase();
    const servidorEn = new Date(base.dispositivoEn.getTime() + 3 * 3_600_000);
    const r = validarEscaneo({
      ...base,
      servidorEn,
      enviadoEn: new Date(servidorEn.getTime() + 2_000),
    });
    expect(r.relojSospechoso).toBe(false);
    expect(r.valido).toBe(true);
  });

  it("mide servidor menos hora de envio: 10 min exactos no es sospechoso", () => {
    const base = entradaBase();
    const r = validarEscaneo({
      ...base,
      enviadoEn: new Date(base.servidorEn.getTime() - 10 * 60_000),
    });
    expect(r.relojSospechoso).toBe(false);
  });

  it("es sospechoso si el reloj esta atrasado mas que el umbral al enviar", () => {
    const base = entradaBase();
    const r = validarEscaneo({
      ...base,
      enviadoEn: new Date(base.servidorEn.getTime() - 10 * 60_000 - 1),
    });
    expect(r.relojSospechoso).toBe(true);
  });

  it("es sospechoso si el reloj esta adelantado mas que el umbral al enviar", () => {
    const base = entradaBase();
    const r = validarEscaneo({
      ...base,
      enviadoEn: new Date(base.servidorEn.getTime() + 10 * 60_000 + 1),
    });
    expect(r.relojSospechoso).toBe(true);
  });

  it("token desconocido tambien usa la hora de envio", () => {
    const base = entradaBase();
    const servidorEn = min(180);
    const r = validarEscaneo({
      ...base,
      punto: null,
      servidorEn,
      enviadoEn: servidorEn,
    });
    expect(r.relojSospechoso).toBe(false);
  });
});

describe("validarEscaneo: borde inferior de la ventana", () => {
  it("un escaneo exactamente en el inicio es valido", () => {
    const base = entradaBase();
    const r = validarEscaneo({
      ...base,
      dispositivoEn: INICIO,
      servidorEn: INICIO,
    });
    expect(r.motivos).toEqual([]);
  });
});
