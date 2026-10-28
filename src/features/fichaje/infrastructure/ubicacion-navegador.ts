import {
  UbicacionError,
  type UbicacionPort,
} from "../application/ubicacion-port";

type GeoPuntual = Pick<Geolocation, "getCurrentPosition">;

/** Espera por defecto (fichaje): ahi la ubicacion es obligatoria y conviene esperar. */
const ESPERA_MS = 15_000;

const CODIGOS: Record<
  number,
  "permiso_denegado" | "no_disponible" | "timeout"
> = { 1: "permiso_denegado", 2: "no_disponible", 3: "timeout" };

/**
 * Adaptador de navigator.geolocation. Solo getCurrentPosition: no existe ningun
 * camino hacia watchPosition (R3.5, Ley 25.326). `esperaMs` acota cuanto se espera al GPS.
 */
export function crearUbicacionNavegador(
  geo: GeoPuntual | undefined = typeof navigator === "undefined"
    ? undefined
    : navigator.geolocation,
  { esperaMs = ESPERA_MS }: { esperaMs?: number } = {},
): UbicacionPort {
  return {
    posicionPuntual: () =>
      new Promise((resolve, reject) => {
        if (!geo) return reject(new UbicacionError("no_disponible"));
        geo.getCurrentPosition(
          (p) =>
            resolve({
              lat: p.coords.latitude,
              lng: p.coords.longitude,
              precisionM: p.coords.accuracy,
            }),
          (e) =>
            reject(
              new UbicacionError(CODIGOS[e.code] ?? "no_disponible", e.message),
            ),
          { enableHighAccuracy: true, timeout: esperaMs, maximumAge: 0 },
        );
      }),
  };
}
