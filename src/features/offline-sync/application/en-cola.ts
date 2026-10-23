import type { RondaGuardia } from "@/features/rondas/application/consultas-guardia";

import type { ItemCola } from "../domain/cola";
import { buscarPuntoPorToken, type PuntoOffline } from "./cache-offline";

/**
 * Marca los puntos de la ronda que tienen un escaneo guardado en el dispositivo y todavia sin
 * confirmar. Incluye los escaneos hechos desde el enlace del QR (sin ronda elegida): el
 * servidor decide a que ronda corresponden, aca solo se muestra que hay algo pendiente.
 */
export function marcarPuntosEnCola(
  ronda: RondaGuardia,
  items: ItemCola[],
  puntos: PuntoOffline[],
): RondaGuardia {
  const pendientes = new Set<string>();
  for (const i of items) {
    if (i.tipo !== "escaneo" || i.estado === "error") continue;
    const { rondaEjecucionId, qrToken } = i.payload;
    if (rondaEjecucionId !== null && rondaEjecucionId !== ronda.id) continue;
    const punto = buscarPuntoPorToken(puntos, qrToken);
    if (punto) pendientes.add(punto.id);
  }
  return {
    ...ronda,
    puntos: ronda.puntos.map((p) => ({
      ...p,
      enCola: !p.escaneado && pendientes.has(p.id),
    })),
  };
}
