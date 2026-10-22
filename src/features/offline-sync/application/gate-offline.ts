import {
  crearUbicacionConGate,
  type UbicacionConGate,
  type UbicacionPort,
} from "@/features/fichaje/application/ubicacion-port";

import {
  bloqueaGps,
  turnoLocal,
  type ItemCola,
  type TurnoLocal,
} from "../domain/cola";

export type EstadoTurnoLocal = { base: TurnoLocal | null; items: ItemCola[] };

/**
 * "En turno" desde el punto de vista del dispositivo: el turno conocido mas los fichajes en
 * cola. Un egreso encolado ya cerro el turno aunque el servidor todavia no lo sepa.
 */
export function turnoAbiertoLocal(
  base: TurnoLocal | null,
  items: ItemCola[],
): boolean {
  return turnoLocal(base, items) !== null && !bloqueaGps(items);
}

/**
 * Gate de GPS para escaneo/novedad (R3.5) alimentado por la cola. `leer` se consulta en CADA
 * lectura: el estado del turno cambia mientras la pantalla esta abierta.
 */
export function crearGateOffline(
  puerto: UbicacionPort,
  leer: () => EstadoTurnoLocal,
): UbicacionConGate {
  return crearUbicacionConGate(puerto, () => {
    const { base, items } = leer();
    return turnoAbiertoLocal(base, items);
  });
}
