import { describe, expect, it } from "vitest";

import type { RondaGuardia } from "@/features/rondas/application/consultas-guardia";

import type { PuntoOffline } from "./cache-offline";
import { marcarPuntosEnCola } from "./en-cola";
import type { ItemCola } from "../domain/cola";

const ronda: RondaGuardia = {
  id: "r1",
  programadaInicio: "2026-01-10T11:00:00.000Z",
  ventanaFin: "2026-01-10T11:35:00.000Z",
  estado: "pendiente",
  sincronizadaTarde: false,
  planNombre: "Plan",
  ordenObligatorio: false,
  puntos: [
    { id: "pa", nombre: "A", orden: 1, escaneado: false },
    { id: "pb", nombre: "B", orden: 2, escaneado: true },
    { id: "pc", nombre: "C", orden: 3, escaneado: false },
  ],
};
const puntos: PuntoOffline[] = [
  { id: "pa", nombre: "A", qrToken: "tok-a", objetivoId: "o", radioM: 30 },
  { id: "pb", nombre: "B", qrToken: "tok-b", objetivoId: "o", radioM: 30 },
  { id: "pc", nombre: "C", qrToken: "tok-c", objetivoId: "o", radioM: 30 },
];
const escaneo = (
  qrToken: string,
  rondaEjecucionId: string | null,
  estado: ItemCola["estado"] = "pendiente",
): ItemCola => ({
  id: `e-${qrToken}-${rondaEjecucionId}`,
  duenoId: "user-1",
  tipo: "escaneo",
  dispositivoEn: "2026-01-10T11:05:00.000Z",
  creadoSeq: 1,
  estado,
  intentos: 0,
  proximoIntento: null,
  errorMotivo: null,
  payload: { qrToken, rondaEjecucionId, lat: 0, lng: 0, precisionM: 5 },
});
const enCola = (r: RondaGuardia) =>
  r.puntos.filter((p) => p.enCola).map((p) => p.id);

describe("marcarPuntosEnCola", () => {
  it("marca el punto de un escaneo encolado para esa ronda", () => {
    const r = marcarPuntosEnCola(ronda, [escaneo("tok-a", "r1")], puntos);
    expect(enCola(r)).toEqual(["pa"]);
  });
  it("tambien los escaneos por enlace del QR, sin ronda elegida", () => {
    const r = marcarPuntosEnCola(ronda, [escaneo("tok-c", null)], puntos);
    expect(enCola(r)).toEqual(["pc"]);
  });
  it("ignora escaneos de otra ronda", () => {
    const r = marcarPuntosEnCola(ronda, [escaneo("tok-a", "otra")], puntos);
    expect(enCola(r)).toEqual([]);
  });
  it("ignora escaneos rechazados (error) y tokens desconocidos", () => {
    const r = marcarPuntosEnCola(
      ronda,
      [escaneo("tok-a", "r1", "error"), escaneo("desconocido", "r1")],
      puntos,
    );
    expect(enCola(r)).toEqual([]);
  });
  it("un punto ya escaneado y confirmado no figura como en cola", () => {
    const r = marcarPuntosEnCola(ronda, [escaneo("tok-b", "r1")], puntos);
    expect(enCola(r)).toEqual([]);
  });
  it("no toca otros tipos de item ni muta la ronda original", () => {
    const fich = {
      ...escaneo("x", null),
      tipo: "fichaje",
    } as unknown as ItemCola;
    const copia = structuredClone(ronda);
    marcarPuntosEnCola(ronda, [fich, escaneo("tok-a", "r1")], puntos);
    expect(ronda).toEqual(copia);
    expect(enCola(marcarPuntosEnCola(ronda, [fich], puntos))).toEqual([]);
  });
});
