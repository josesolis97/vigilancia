import {
  SinTurnoError,
  UbicacionError,
  type CodigoUbicacion,
  type Posicion,
  type UbicacionConGate,
  type UltimaPosicionPort,
} from "@/features/fichaje/application/ubicacion-port";

import {
  ANTIGUEDAD_UBICACION_MAX_MIN,
  type MotivoInvalido,
} from "../domain/validar-escaneo";

/**
 * Espera maxima al GPS al escanear. Mas corta que en el fichaje: en un subsuelo no hay
 * señal y el escaneo sigue igual con la ultima posicion o sin_gps.
 */
export const ESPERA_GPS_ESCANEO_MS = 6_000;

export type OrigenUbicacion = "actual" | "previa" | "sin_gps";

export type DatosEscaneo = {
  /** UUID generado en el cliente: clave de idempotencia (R6.4). */
  id: string;
  qrToken: string;
  /** Ronda en curso elegida por el guardia; null = que el servidor la resuelva. */
  rondaEjecucionId: string | null;
  /** null solo con origen `sin_gps`. */
  lat: number | null;
  lng: number | null;
  precisionM: number | null;
  /** Sin informar (escaneos encolados por versiones viejas) = `actual`. */
  origenUbicacion?: OrigenUbicacion;
  /** Hora de la lectura `previa` (ISO); null en los demas origenes. */
  ubicacionEn?: string | null;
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

/** Ubicacion que viaja con el escaneo (campos de DatosEscaneo). */
export type UbicacionEscaneo = Pick<
  DatosEscaneo,
  "lat" | "lng" | "precisionM" | "ubicacionEn"
> & { origenUbicacion: OrigenUbicacion };

export type LecturaEscaneo =
  | {
      estado: "ok";
      ubicacion: UbicacionEscaneo;
      /** Por que no hubo lectura actual (si no la hubo). */
      codigo?: CodigoUbicacion;
    }
  | { estado: "sin_turno" };

export type OpcionesLectura = {
  precisionMaxM: number;
  /** Respaldo: se lee si no hay lectura precisa y se actualiza si la hay. */
  ultima: UltimaPosicionPort;
  ahora?: Date;
};

const actual = (p: Posicion): UbicacionEscaneo => ({
  origenUbicacion: "actual",
  lat: p.lat,
  lng: p.lng,
  precisionM: p.precisionM,
  ubicacionEn: null,
});

/**
 * Lectura puntual al escanear. Pasa por el gate: sin turno abierto el puerto de
 * ubicacion ni se toca (R3.5). Nunca bloquea el escaneo por falta de GPS (subsuelos):
 *   1. lectura actual precisa;
 *   2. si no, la ultima posicion precisa del dispositivo de hasta 20 min (`previa`);
 *   3. si no, la lectura actual imprecisa;
 *   4. si no hubo ninguna, `sin_gps`.
 * El servidor decide segun el punto: en uno interior la ubicacion no invalida el escaneo.
 */
export async function leerPosicionParaEscaneo(
  ubicacion: Pick<UbicacionConGate, "enTurno">,
  opciones: OpcionesLectura,
): Promise<LecturaEscaneo> {
  let posicion: Posicion | null = null;
  let codigo: CodigoUbicacion | undefined;
  try {
    posicion = await ubicacion.enTurno();
  } catch (e) {
    if (e instanceof SinTurnoError) return { estado: "sin_turno" };
    codigo = e instanceof UbicacionError ? e.codigo : "no_disponible";
  }
  const ahora = opciones.ahora ?? new Date();
  if (posicion && posicion.precisionM <= opciones.precisionMaxM) {
    opciones.ultima.guardar({ ...posicion, en: ahora.toISOString() });
    return { estado: "ok", ubicacion: actual(posicion) };
  }
  const previa = opciones.ultima.leer();
  if (previa && previa.precisionM <= opciones.precisionMaxM) {
    const edadMs = ahora.getTime() - Date.parse(previa.en);
    if (edadMs >= 0 && edadMs <= ANTIGUEDAD_UBICACION_MAX_MIN * 60_000) {
      return {
        estado: "ok",
        codigo,
        ubicacion: {
          origenUbicacion: "previa",
          lat: previa.lat,
          lng: previa.lng,
          precisionM: previa.precisionM,
          ubicacionEn: previa.en,
        },
      };
    }
  }
  if (posicion) return { estado: "ok", ubicacion: actual(posicion) };
  return {
    estado: "ok",
    codigo,
    ubicacion: {
      origenUbicacion: "sin_gps",
      lat: null,
      lng: null,
      precisionM: null,
      ubicacionEn: null,
    },
  };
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
