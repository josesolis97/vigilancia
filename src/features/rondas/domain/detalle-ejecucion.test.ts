import { describe, expect, it } from "vitest";

import {
  construirDetalle,
  type EscaneoDetalle,
  type PuntoDetalle,
} from "./detalle-ejecucion";

const FIN = "2026-10-21T11:35:00.000Z";
const puntos: PuntoDetalle[] = [
  { id: "b", nombre: "Depósito", orden: 2 },
  { id: "a", nombre: "Portón", orden: 1 },
  { id: "c", nombre: "Techo", orden: 3 },
];
const esc = (
  id: string,
  extra: Partial<EscaneoDetalle> = {},
): EscaneoDetalle => ({
  id,
  puntoId: "a",
  tokenLeido: "tok",
  guardiaNombre: "Ana",
  dispositivoEn: "2026-10-21T11:05:00.000Z",
  servidorEn: "2026-10-21T11:05:01.000Z",
  precisionM: 10,
  distanciaM: 5,
  valido: true,
  motivos: [],
  relojSospechoso: false,
  ...extra,
});

describe("construirDetalle", () => {
  it("ordena los puntos por orden del snapshot", () => {
    const d = construirDetalle(puntos, [], FIN);
    expect(d.filas.map((f) => f.punto.id)).toEqual(["a", "b", "c"]);
  });

  it("un punto con un escaneo valido queda escaneado; sin escaneos, pendiente", () => {
    const d = construirDetalle(puntos, [esc("1")], FIN);
    expect(d.filas[0].estado).toBe("escaneado");
    expect(d.filas[1].estado).toBe("pendiente");
  });

  it("un punto con solo escaneos invalidos sigue pendiente pero los muestra", () => {
    const d = construirDetalle(
      puntos,
      [esc("1", { valido: false, motivos: ["fuera_de_radio"] })],
      FIN,
    );
    expect(d.filas[0].estado).toBe("pendiente");
    expect(d.filas[0].escaneos).toHaveLength(1);
  });

  it("agrupa varios escaneos por punto en orden cronologico del servidor", () => {
    const d = construirDetalle(
      puntos,
      [
        esc("2", { servidorEn: "2026-10-21T11:09:00.000Z" }),
        esc("1", {
          servidorEn: "2026-10-21T11:06:00.000Z",
          valido: false,
          motivos: ["precision_baja"],
        }),
      ],
      FIN,
    );
    expect(d.filas[0].escaneos.map((e) => e.id)).toEqual(["1", "2"]);
    expect(d.filas[0].estado).toBe("escaneado");
  });

  it("los escaneos sin punto o de un punto fuera del snapshot van a sueltos", () => {
    const d = construirDetalle(
      puntos,
      [
        esc("1", {
          puntoId: null,
          valido: false,
          motivos: ["token_desconocido"],
        }),
        esc("2", { puntoId: "zzz", valido: false, motivos: ["punto_ajeno"] }),
      ],
      FIN,
    );
    expect(d.sueltos.map((e) => e.id)).toEqual(["1", "2"]);
    expect(d.filas.every((f) => f.escaneos.length === 0)).toBe(true);
  });

  it("cuenta puntos escaneados, escaneos validos e invalidos", () => {
    const d = construirDetalle(
      puntos,
      [
        esc("1"),
        esc("2", { puntoId: "b" }),
        esc("3", { valido: false, motivos: ["duplicado_punto"] }),
      ],
      FIN,
    );
    expect(d.resumen).toEqual({
      puntosTotales: 3,
      puntosEscaneados: 2,
      validos: 2,
      invalidos: 1,
    });
  });

  it("marca llegoTarde cuando el servidor lo registro despues del cierre", () => {
    const d = construirDetalle(
      puntos,
      [
        esc("1", { servidorEn: "2026-10-21T11:35:00.000Z" }),
        esc("2", { puntoId: "b", servidorEn: "2026-10-21T11:35:00.001Z" }),
      ],
      FIN,
    );
    expect(d.filas[0].escaneos[0].llegoTarde).toBe(false);
    expect(d.filas[1].escaneos[0].llegoTarde).toBe(true);
  });
});
