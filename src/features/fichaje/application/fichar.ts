import type { TipoFichaje } from "../domain/turno";
import {
  UbicacionError,
  type CodigoUbicacion,
  type Posicion,
  type UbicacionConGate,
  type UltimaPosicionPort,
} from "./ubicacion-port";

export type DatosFichaje = {
  /** UUID generado en el cliente: clave de idempotencia (R6.4). */
  id: string;
  objetivoId: string;
  tipo: TipoFichaje;
  lat: number;
  lng: number;
  precisionM: number;
  dispositivoEn: string;
};

export type MotivoEnvio =
  | "turno_ya_abierto"
  | "sin_turno_abierto"
  | "objetivo_distinto"
  | "no_autorizado"
  | "error";

/** `pendiente`: guardado en el dispositivo, todavia sin ack del servidor (offline). */
export type ResultadoEnvio =
  { ok: true; pendiente?: boolean } | { ok: false; motivo: MotivoEnvio };

export type LecturaFichaje =
  | { estado: "ok"; posicion: Posicion }
  | { estado: "precision_baja"; posicion: Posicion }
  | { estado: "error_ubicacion"; codigo: CodigoUbicacion };

/**
 * Lee la ubicacion puntual del fichaje; nunca devuelve posicion si hubo error. Una lectura
 * precisa queda como ultima posicion del dispositivo (respaldo de escaneos en subsuelos).
 */
export async function leerPosicionParaFichaje(
  ubicacion: Pick<UbicacionConGate, "paraFichaje">,
  precisionMaxM: number,
  ultima?: Pick<UltimaPosicionPort, "guardar">,
): Promise<LecturaFichaje> {
  try {
    const posicion = await ubicacion.paraFichaje();
    if (posicion.precisionM > precisionMaxM) {
      return { estado: "precision_baja", posicion };
    }
    ultima?.guardar({ ...posicion, en: new Date().toISOString() });
    return { estado: "ok", posicion };
  } catch (e) {
    return {
      estado: "error_ubicacion",
      codigo: e instanceof UbicacionError ? e.codigo : "no_disponible",
    };
  }
}

/** Traduce el mensaje de la RPC registrar_fichaje a un motivo estable. */
export function motivoDeError(mensaje: string): MotivoEnvio {
  for (const m of [
    "turno_ya_abierto",
    "sin_turno_abierto",
    "objetivo_distinto",
  ] as const) {
    if (mensaje.includes(m)) return m;
  }
  return /no asignado|solo un guardia|no accesible/.test(mensaje)
    ? "no_autorizado"
    : "error";
}
