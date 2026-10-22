import { describe, expect, it } from "vitest";

import {
  calcularEstadoRonda,
  reconciliarRonda,
  type EntradaReconciliacion,
} from "./estado-ronda";

const FIN = new Date("2026-01-10T12:15:00.000Z");
const antes = new Date(FIN.getTime() - 60_000);
const despues = new Date(FIN.getTime() + 60_000);
const REQ = ["a", "b", "c"];
const esc = (...ids: string[]) => ids.map((puntoId) => ({ puntoId }));

describe("calcularEstadoRonda (R4.3)", () => {
  const casos: [string, string[], Date, string][] = [
    ["sin escaneos dentro de la ventana", [], antes, "pendiente"],
    ["un escaneo valido dentro de la ventana", ["a"], antes, "en_curso"],
    ["todos los puntos dentro de la ventana", REQ, antes, "completa"],
    ["en el instante exacto del cierre aun no vence", [], FIN, "pendiente"],
    ["cerrada sin escaneos", [], despues, "vencida"],
    ["cerrada con 2 de 3 puntos", ["a", "b"], despues, "incompleta"],
    ["cerrada con todos los puntos", REQ, despues, "completa"],
    [
      "reescaneo del mismo punto cuenta una vez",
      ["a", "a", "a"],
      antes,
      "en_curso",
    ],
    [
      "puntos fuera del snapshot no cuentan",
      ["x", "y", "z"],
      despues,
      "vencida",
    ],
  ];
  it.each(casos)("%s -> %s", (_n, ids, ahora, esperado) => {
    expect(
      calcularEstadoRonda({
        puntosRequeridos: REQ,
        escaneosValidos: esc(...ids),
        ventanaFin: FIN,
        ahora,
      }),
    ).toBe(esperado);
  });

  it("con tres escaneos de puntos repetidos no completa", () => {
    expect(
      calcularEstadoRonda({
        puntosRequeridos: REQ,
        escaneosValidos: esc("a", "a", "b"),
        ventanaFin: FIN,
        ahora: antes,
      }),
    ).toBe("en_curso");
  });

  it("una ronda sin puntos requeridos nunca queda completa", () => {
    expect(
      calcularEstadoRonda({
        puntosRequeridos: [],
        escaneosValidos: [],
        ventanaFin: FIN,
        ahora: antes,
      }),
    ).toBe("pendiente");
  });
});

function entrada(extra: Partial<EntradaReconciliacion>): EntradaReconciliacion {
  return {
    estadoActual: "vencida",
    sincronizadaTarde: false,
    puntosRequeridos: REQ,
    escaneosValidos: [],
    ventanaFin: FIN,
    ahora: despues,
    ...extra,
  };
}
const tarde = (puntoId: string) => ({
  puntoId,
  servidorEn: new Date(FIN.getTime() + 30_000),
});
const aTiempo = (puntoId: string) => ({
  puntoId,
  servidorEn: new Date(FIN.getTime() - 30_000),
});

describe("reconciliarRonda: escaneo offline sincronizado tarde (decision #240)", () => {
  it("vencida con un escaneo valido tardio pasa a incompleta y marca sincronizada_tarde", () => {
    expect(
      reconciliarRonda(entrada({ escaneosValidos: [tarde("a")] })),
    ).toEqual({ estado: "incompleta", sincronizadaTarde: true });
  });

  it("vencida con todos los puntos tardios pasa a completa", () => {
    expect(
      reconciliarRonda(
        entrada({ escaneosValidos: [tarde("a"), tarde("b"), tarde("c")] }),
      ),
    ).toEqual({ estado: "completa", sincronizadaTarde: true });
  });

  it("incompleta mejora a completa con el ultimo punto tardio", () => {
    expect(
      reconciliarRonda(
        entrada({
          estadoActual: "incompleta",
          escaneosValidos: [aTiempo("a"), aTiempo("b"), tarde("c")],
        }),
      ),
    ).toEqual({ estado: "completa", sincronizadaTarde: true });
  });

  it("completa nunca cambia, ni siquiera con escaneos tardios", () => {
    expect(
      reconciliarRonda(
        entrada({
          estadoActual: "completa",
          sincronizadaTarde: false,
          escaneosValidos: [tarde("a")],
        }),
      ),
    ).toEqual({ estado: "completa", sincronizadaTarde: false });
  });

  it("no degrada: incompleta no vuelve a vencida aunque falten escaneos", () => {
    expect(
      reconciliarRonda(
        entrada({ estadoActual: "incompleta", escaneosValidos: [] }),
      ).estado,
    ).toBe("incompleta");
  });

  it("sin escaneos tardios no marca sincronizada_tarde", () => {
    expect(
      reconciliarRonda(
        entrada({
          estadoActual: "en_curso",
          escaneosValidos: [aTiempo("a")],
        }),
      ),
    ).toEqual({ estado: "incompleta", sincronizadaTarde: false });
  });

  it("sincronizada_tarde ya marcada se conserva", () => {
    expect(
      reconciliarRonda(
        entrada({
          estadoActual: "incompleta",
          sincronizadaTarde: true,
          escaneosValidos: [aTiempo("a")],
        }),
      ).sincronizadaTarde,
    ).toBe(true);
  });

  it("un escaneo tardio de un punto ya contado a tiempo no marca la bandera", () => {
    expect(
      reconciliarRonda(
        entrada({
          estadoActual: "incompleta",
          escaneosValidos: [aTiempo("a"), tarde("a")],
        }),
      ).sincronizadaTarde,
    ).toBe(false);
  });

  it("dentro de la ventana se comporta como el calculo directo", () => {
    expect(
      reconciliarRonda(
        entrada({
          estadoActual: "pendiente",
          ahora: antes,
          escaneosValidos: [aTiempo("a")],
        }),
      ),
    ).toEqual({ estado: "en_curso", sincronizadaTarde: false });
  });
});

describe("reconciliarRonda: bordes de sincronizada_tarde", () => {
  it("un escaneo registrado exactamente en el cierre no es tardio", () => {
    expect(
      reconciliarRonda(
        entrada({
          estadoActual: "en_curso",
          escaneosValidos: [{ puntoId: "a", servidorEn: FIN }],
        }),
      ).sincronizadaTarde,
    ).toBe(false);
  });

  it("un escaneo tardio de un punto ajeno al snapshot no marca la bandera", () => {
    expect(
      reconciliarRonda(
        entrada({
          estadoActual: "vencida",
          escaneosValidos: [tarde("x")],
        }),
      ),
    ).toEqual({ estado: "vencida", sincronizadaTarde: false });
  });
});
