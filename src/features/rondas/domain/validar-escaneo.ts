import { distanciaHaversineM } from "@/shared/geo/haversine";

/**
 * Validacion pura de un escaneo (R4.4-R4.7). Espejo en SQL: registrar_escaneo
 * (paridad verificada con tests/fixtures/validar-escaneo.json).
 */

export type MotivoInvalido =
  | "token_desconocido"
  | "sin_turno"
  | "objetivo_incorrecto"
  | "punto_ajeno"
  | "fuera_de_radio"
  | "precision_baja"
  | "fuera_de_ventana"
  | "duplicado_punto"
  | "orden_incorrecto";

export type PuntoLeido = {
  id: string;
  objetivoId: string;
  lat: number;
  lng: number;
  radioM: number;
};

export type EjecucionValidable = {
  objetivoId: string;
  inicio: Date;
  /** Inicio + ventana + tolerancia. */
  ventanaFin: Date;
  ordenObligatorio: boolean;
  /** Puntos del snapshot (no del plan vivo). */
  puntos: { puntoControlId: string; orden: number }[];
};

export type EntradaEscaneo = {
  /** Punto resuelto por token; null si el token es desconocido, inactivo o no accesible. */
  punto: PuntoLeido | null;
  /** Objetivo del turno abierto del guardia; null si no esta en turno. */
  turnoObjetivoId: string | null;
  /** Ronda contra la que se valida; null si no hay ninguna vigente. */
  ejecucion: EjecucionValidable | null;
  /** Puntos de la ejecucion ya contados con escaneos validos. */
  puntosContados: string[];
  ubicacion: { lat: number; lng: number; precisionM: number };
  dispositivoEn: Date;
  /**
   * Hora del reloj del dispositivo al ENVIAR (no al capturar). Con la cola offline un escaneo
   * puede llegar horas despues: el desfasaje de reloj (R4.7) se mide contra el momento del
   * envio. Sin ella (clientes viejos) se usa dispositivoEn.
   */
  enviadoEn?: Date;
  servidorEn: Date;
  precisionMaxM: number;
  umbralRelojMin: number;
};

export type ResultadoValidacion = {
  valido: boolean;
  motivos: MotivoInvalido[];
  distanciaM: number | null;
  relojSospechoso: boolean;
};

export function validarEscaneo(e: EntradaEscaneo): ResultadoValidacion {
  const relojDispositivo = e.enviadoEn ?? e.dispositivoEn;
  const relojSospechoso =
    Math.abs(e.servidorEn.getTime() - relojDispositivo.getTime()) >
    e.umbralRelojMin * 60_000;

  if (!e.punto) {
    return {
      valido: false,
      motivos: ["token_desconocido"],
      distanciaM: null,
      relojSospechoso,
    };
  }

  const motivos: MotivoInvalido[] = [];
  const { punto, ejecucion } = e;

  if (e.turnoObjetivoId === null) motivos.push("sin_turno");
  else if (e.turnoObjetivoId !== punto.objetivoId)
    motivos.push("objetivo_incorrecto");

  const distanciaM = distanciaHaversineM(e.ubicacion, punto);
  if (distanciaM > punto.radioM) motivos.push("fuera_de_radio");
  if (e.ubicacion.precisionM > e.precisionMaxM) motivos.push("precision_baja");

  if (!ejecucion) {
    motivos.push("fuera_de_ventana");
  } else if (ejecucion.objetivoId !== punto.objetivoId) {
    if (!motivos.includes("objetivo_incorrecto")) motivos.push("punto_ajeno");
  } else {
    const delPlan = ejecucion.puntos.find((p) => p.puntoControlId === punto.id);
    if (!delPlan) motivos.push("punto_ajeno");
    if (
      e.dispositivoEn < ejecucion.inicio ||
      e.dispositivoEn > ejecucion.ventanaFin
    ) {
      motivos.push("fuera_de_ventana");
    }
    if (delPlan) {
      if (e.puntosContados.includes(punto.id)) {
        motivos.push("duplicado_punto");
      } else if (ejecucion.ordenObligatorio) {
        const siguiente = Math.min(
          ...ejecucion.puntos
            .filter((p) => !e.puntosContados.includes(p.puntoControlId))
            .map((p) => p.orden),
        );
        if (delPlan.orden !== siguiente) motivos.push("orden_incorrecto");
      }
    }
  }

  return {
    valido: motivos.length === 0,
    motivos,
    distanciaM,
    relojSospechoso,
  };
}
