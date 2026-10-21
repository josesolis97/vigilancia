import { describe, expect, it } from "vitest";

import fixtures from "../../../tests/fixtures/haversine.json";
import { distanciaHaversineM } from "./haversine";

describe("distanciaHaversineM (fixtures compartidas con SQL)", () => {
  it.each(fixtures.casos)("$nombre", (caso) => {
    const d = distanciaHaversineM(caso.a, caso.b);
    expect(Math.abs(d - caso.distanciaM)).toBeLessThanOrEqual(caso.toleranciaM);
  });

  it("es simetrica", () => {
    const a = { lat: -34.6, lng: -58.4 };
    const b = { lat: -34.7, lng: -58.5 };
    expect(distanciaHaversineM(a, b)).toBeCloseTo(distanciaHaversineM(b, a), 6);
  });
});
