export type Coordenada = { lat: number; lng: number };

const RADIO_TIERRA_M = 6371000;
const aRadianes = (grados: number) => (grados * Math.PI) / 180;

/** Distancia en metros sobre la esfera (formula de Haversine). Espejo de SQL. */
export function distanciaHaversineM(a: Coordenada, b: Coordenada): number {
  const dLat = aRadianes(b.lat - a.lat);
  const dLng = aRadianes(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(aRadianes(a.lat)) *
      Math.cos(aRadianes(b.lat)) *
      Math.sin(dLng / 2) ** 2;
  return 2 * RADIO_TIERRA_M * Math.asin(Math.min(1, Math.sqrt(h)));
}
