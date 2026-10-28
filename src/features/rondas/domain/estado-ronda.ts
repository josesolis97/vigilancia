import type { EstadoRonda } from "./plan";

/**
 * Estado derivado de una ronda (R4.3) a partir de sus escaneos validos.
 * Espejo en SQL: recalcular_estado().
 */

export type EntradaEstado = {
  /** Puntos del snapshot de la ejecucion. */
  puntosRequeridos: string[];
  /** Escaneos validos (puede haber repetidos: un punto cuenta una vez, R4.6). */
  escaneosValidos: { puntoId: string }[];
  ventanaFin: Date;
  ahora: Date;
};

function puntosContados(
  requeridos: string[],
  escaneos: { puntoId: string }[],
): Set<string> {
  const req = new Set(requeridos);
  return new Set(escaneos.map((e) => e.puntoId).filter((id) => req.has(id)));
}

export function calcularEstadoRonda(e: EntradaEstado): EstadoRonda {
  const contados = puntosContados(e.puntosRequeridos, e.escaneosValidos).size;
  if (e.puntosRequeridos.length > 0 && contados === e.puntosRequeridos.length)
    return "completa";
  if (e.ahora > e.ventanaFin) return contados > 0 ? "incompleta" : "vencida";
  return contados > 0 ? "en_curso" : "pendiente";
}

// Orden de "mejora": un estado nunca se degrada (decision #240).
const RANGO: Record<EstadoRonda, number> = {
  pendiente: 0,
  en_curso: 1,
  vencida: 2,
  incompleta: 3,
  completa: 4,
};

export type EntradaReconciliacion = EntradaEstado & {
  estadoActual: EstadoRonda;
  sincronizadaTarde: boolean;
  /** Los escaneos validos incluyen cuando los registro el servidor. */
  escaneosValidos: { puntoId: string; servidorEn: Date }[];
};

/**
 * Recalcula tras un escaneo (posiblemente offline y sincronizado tarde).
 * `completa` es terminal; vencida/incompleta pueden mejorar y se marcan
 * sincronizada_tarde si algun punto contado llego despues del cierre.
 */
export function reconciliarRonda(e: EntradaReconciliacion): {
  estado: EstadoRonda;
  sincronizadaTarde: boolean;
} {
  if (e.estadoActual === "completa") {
    return { estado: "completa", sincronizadaTarde: e.sincronizadaTarde };
  }
  const calculado = calcularEstadoRonda(e);
  const estado =
    RANGO[calculado] >= RANGO[e.estadoActual] ? calculado : e.estadoActual;

  // Primer escaneo (por servidor_en) de cada punto requerido: es el que lo cuenta.
  const primero = new Map<string, Date>();
  const req = new Set(e.puntosRequeridos);
  for (const s of e.escaneosValidos) {
    if (!req.has(s.puntoId)) continue;
    const previo = primero.get(s.puntoId);
    if (!previo || s.servidorEn < previo) primero.set(s.puntoId, s.servidorEn);
  }
  const hayTardio = [...primero.values()].some((t) => t > e.ventanaFin);
  return { estado, sincronizadaTarde: e.sincronizadaTarde || hayTardio };
}
