import { describe, expect, it } from "vitest";

import fixtures from "../fixtures/haversine.json";
import { clientePorUsuario } from "./helpers";

// Paridad TS <-> SQL: mismas fixtures que src/shared/geo/haversine.test.ts (NF1).
describe("distancia_haversine_m (SQL) con fixtures compartidas", () => {
  it.each(fixtures.casos)("$nombre", async (caso) => {
    const c = await clientePorUsuario("guardia_x");
    const r = await c.rpc("distancia_haversine_m", {
      lat1: caso.a.lat,
      lng1: caso.a.lng,
      lat2: caso.b.lat,
      lng2: caso.b.lng,
    });
    expect(r.error).toBeNull();
    expect(Math.abs(r.data - caso.distanciaM)).toBeLessThanOrEqual(
      caso.toleranciaM,
    );
  });
});
