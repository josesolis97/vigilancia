import { describe, expect, it } from "vitest";

import {
  formatearDiaISO,
  formatearFechaHora,
  formatearFechaHoraCompleta,
  formatearHora,
} from "./formato";

const TZ = "America/Argentina/Buenos_Aires";

describe("formatearHora", () => {
  it("convierte UTC a la zona de la empresa en 24 h", () => {
    expect(formatearHora("2026-01-01T11:30:00Z", TZ)).toBe("08:30");
  });

  it("es independiente de la zona del servidor/navegador", () => {
    expect(formatearHora("2026-01-01T23:05:00Z", "UTC")).toBe("23:05");
    expect(formatearHora("2026-01-01T23:05:00Z", TZ)).toBe("20:05");
  });
});

describe("formatearFechaHora", () => {
  it("incluye dia y mes en formato local", () => {
    expect(formatearFechaHora("2026-03-05T11:30:00Z", TZ)).toBe("05/03 08:30");
  });

  it("cruza de dia segun la zona", () => {
    expect(formatearFechaHora("2026-03-05T01:30:00Z", TZ)).toBe("04/03 22:30");
  });
});

describe("formatearFechaHoraCompleta", () => {
  it("incluye el anio y la hora local", () => {
    expect(formatearFechaHoraCompleta("2026-10-24T02:30:00Z", TZ)).toBe(
      "23/10/2026 23:30",
    );
  });

  it("cruza de anio segun la zona", () => {
    expect(formatearFechaHoraCompleta("2027-01-01T02:00:00Z", TZ)).toBe(
      "31/12/2026 23:00",
    );
  });
});

describe("formatearDiaISO", () => {
  it("pasa AAAA-MM-DD a dd/MM/AAAA", () => {
    expect(formatearDiaISO("2026-10-03")).toBe("03/10/2026");
  });
});
