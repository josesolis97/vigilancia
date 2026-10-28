import { describe, expect, it, vi } from "vitest";

import { UbicacionError } from "../application/ubicacion-port";
import { crearUbicacionNavegador } from "./ubicacion-navegador";

type Geo = Pick<Geolocation, "getCurrentPosition" | "watchPosition">;

function geoMock(
  resultado:
    | { ok: GeolocationCoordinates }
    | { error: { code: number; message: string } },
) {
  const getCurrentPosition = vi.fn(
    (ok: PositionCallback, ko: PositionErrorCallback) => {
      if ("ok" in resultado)
        ok({ coords: resultado.ok, timestamp: 1 } as GeolocationPosition);
      else ko(resultado.error as GeolocationPositionError);
    },
  );
  const watchPosition = vi.fn(() => 1);
  return { getCurrentPosition, watchPosition } as unknown as Geo & {
    getCurrentPosition: typeof getCurrentPosition;
    watchPosition: typeof watchPosition;
  };
}

describe("crearUbicacionNavegador (solo lectura puntual)", () => {
  it("devuelve lat, lng y precision de getCurrentPosition", async () => {
    const geo = geoMock({
      ok: {
        latitude: -34.6,
        longitude: -58.4,
        accuracy: 18,
      } as GeolocationCoordinates,
    });
    const pos = await crearUbicacionNavegador(geo).posicionPuntual();
    expect(pos).toEqual({ lat: -34.6, lng: -58.4, precisionM: 18 });
    expect(geo.getCurrentPosition).toHaveBeenCalledTimes(1);
  });

  it("espera 15 s por defecto y acepta una espera mas corta", async () => {
    const geo = geoMock({
      ok: { latitude: 0, longitude: 0, accuracy: 5 } as GeolocationCoordinates,
    });
    await crearUbicacionNavegador(geo).posicionPuntual();
    await crearUbicacionNavegador(geo, { esperaMs: 6_000 }).posicionPuntual();
    expect(
      geo.getCurrentPosition.mock.calls.map(
        (c) => (c as unknown[])[2] as PositionOptions,
      ),
    ).toMatchObject([{ timeout: 15_000 }, { timeout: 6_000 }]);
  });

  it("nunca usa watchPosition", async () => {
    const geo = geoMock({
      ok: { latitude: 0, longitude: 0, accuracy: 5 } as GeolocationCoordinates,
    });
    const u = crearUbicacionNavegador(geo);
    await u.posicionPuntual();
    await u.posicionPuntual();
    expect(geo.watchPosition).not.toHaveBeenCalled();
  });

  it.each([
    [1, "permiso_denegado"],
    [2, "no_disponible"],
    [3, "timeout"],
  ])("traduce el error %i a %s", async (code, codigo) => {
    const geo = geoMock({ error: { code, message: "x" } });
    await expect(
      crearUbicacionNavegador(geo).posicionPuntual(),
    ).rejects.toMatchObject({ name: "UbicacionError", codigo });
    await expect(
      crearUbicacionNavegador(geo).posicionPuntual(),
    ).rejects.toBeInstanceOf(UbicacionError);
  });

  it("sin API de geolocalizacion informa no_disponible", async () => {
    await expect(
      crearUbicacionNavegador(undefined).posicionPuntual(),
    ).rejects.toMatchObject({ codigo: "no_disponible" });
  });
});
