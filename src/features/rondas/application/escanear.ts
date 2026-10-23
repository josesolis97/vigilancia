import {
  SinTurnoError,
  UbicacionError,
  type CodigoUbicacion,
  type Posicion,
  type UbicacionConGate,
} from "@/features/fichaje/application/ubicacion-port";

import type { MotivoInvalido } from "../domain/validar-escaneo";

export type DatosEscaneo = {
  /** UUID generado en el cliente: clave de idempotencia (R6.4). */
  id: string;
  qrToken: string;
  /** Ronda en curso elegida por el guardia; null = que el servidor la resuelva. */
  rondaEjecucionId: string | null;
  lat: number;
  lng: number;
  precisionM: number;
  dispositivoEn: string;
};

export type ResultadoEscaneo =
  | {
      ok: true;
      valido: boolean;
      motivos: MotivoInvalido[];
      distanciaM: number | null;
      relojSospechoso: boolean;
      rondaEjecucionId: string | null;
      puntoControlId: string | null;
      puntoNombre: string | null;
      radioM: number | null;
    }
  | { ok: false; motivo: "ubicacion_requerida" | "no_autorizado" | "error" }
  /** Guardado en el dispositivo; el servidor lo valida al sincronizar (offline). */
  | {
      ok: false;
      motivo: "encolado";
      puntoControlId: string | null;
      puntoNombre: string | null;
    };

export type LecturaEscaneo =
  | { estado: "ok"; posicion: Posicion }
  | { estado: "sin_turno" }
  | { estado: "error_ubicacion"; codigo: CodigoUbicacion };

/**
 * Lectura puntual al escanear. Pasa por el gate: sin turno abierto el puerto de
 * ubicacion ni se toca (R3.5).
 */
export async function leerPosicionParaEscaneo(
  ubicacion: Pick<UbicacionConGate, "enTurno">,
): Promise<LecturaEscaneo> {
  try {
    return { estado: "ok", posicion: await ubicacion.enTurno() };
  } catch (e) {
    if (e instanceof SinTurnoError) return { estado: "sin_turno" };
    return {
      estado: "error_ubicacion",
      codigo: e instanceof UbicacionError ? e.codigo : "no_disponible",
    };
  }
}

export function motivoDeErrorEscaneo(
  mensaje: string,
): "ubicacion_requerida" | "no_autorizado" | "error" {
  if (mensaje.includes("ubicacion_requerida")) return "ubicacion_requerida";
  return /solo un guardia|no accesible/.test(mensaje)
    ? "no_autorizado"
    : "error";
}

export type FilaEscaneo = {
  valido: boolean;
  motivos: string[];
  distancia_m: number | null;
  reloj_sospechoso: boolean;
  ronda_ejecucion_id: string | null;
  punto_control_id: string | null;
};

export function resultadoDeFila(
  fila: FilaEscaneo,
  punto: { nombre: string; radioM: number } | null,
): Extract<ResultadoEscaneo, { ok: true }> {
  return {
    ok: true,
    valido: fila.valido,
    motivos: fila.motivos as MotivoInvalido[],
    distanciaM: fila.distancia_m,
    relojSospechoso: fila.reloj_sospechoso,
    rondaEjecucionId: fila.ronda_ejecucion_id,
    puntoControlId: fila.punto_control_id,
    puntoNombre: punto?.nombre ?? null,
    radioM: punto?.radioM ?? null,
  };
}
