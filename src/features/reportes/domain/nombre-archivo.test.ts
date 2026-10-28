import { describe, expect, it } from "vitest";

import { nombreArchivoReporte } from "./nombre-archivo";

describe("nombreArchivoReporte", () => {
  it("slug del objetivo + rango", () => {
    expect(nombreArchivoReporte("Planta Sur", "2026-10-01", "2026-10-07")).toBe(
      "reporte-planta-sur-2026-10-01_2026-10-07.pdf",
    );
  });

  it("quita tildes y la enie", () => {
    expect(
      nombreArchivoReporte("Depósito Ñandú", "2026-10-01", "2026-10-01"),
    ).toBe("reporte-deposito-nandu-2026-10-01_2026-10-01.pdf");
  });

  it("no deja caracteres peligrosos para la cabecera ni rutas", () => {
    const n = nombreArchivoReporte(
      'A"B/../\\C;\r\nD',
      "2026-10-01",
      "2026-10-02",
    );
    expect(n).toMatch(/^[a-z0-9_.-]+$/);
    expect(n).not.toContain("..");
  });

  it("el slug se corta en 40 caracteres y no termina en guion", () => {
    expect(
      nombreArchivoReporte("x".repeat(60), "2026-10-01", "2026-10-02"),
    ).toBe("reporte-" + "x".repeat(40) + "-2026-10-01_2026-10-02.pdf");
    expect(
      nombreArchivoReporte("a".repeat(39) + " b", "2026-10-01", "2026-10-02"),
    ).toBe("reporte-" + "a".repeat(39) + "-2026-10-01_2026-10-02.pdf");
  });

  it("colapsa separadores repetidos y recorta los bordes", () => {
    expect(
      nombreArchivoReporte(
        "  Planta   Sur / Norte  ",
        "2026-10-01",
        "2026-10-02",
      ),
    ).toBe("reporte-planta-sur-norte-2026-10-01_2026-10-02.pdf");
    expect(nombreArchivoReporte("¡Hola!", "2026-10-01", "2026-10-02")).toBe(
      "reporte-hola-2026-10-01_2026-10-02.pdf",
    );
  });

  it("pasa a minusculas", () => {
    expect(nombreArchivoReporte("PLANTA", "2026-10-01", "2026-10-02")).toBe(
      "reporte-planta-2026-10-01_2026-10-02.pdf",
    );
  });

  it("acota el largo del nombre", () => {
    const n = nombreArchivoReporte("x".repeat(200), "2026-10-01", "2026-10-02");
    expect(n.length).toBeLessThanOrEqual(80);
    expect(n.endsWith("2026-10-01_2026-10-02.pdf")).toBe(true);
  });

  it("sin nombre utilizable usa 'objetivo'", () => {
    expect(nombreArchivoReporte("¡¡¡", "2026-10-01", "2026-10-02")).toBe(
      "reporte-objetivo-2026-10-01_2026-10-02.pdf",
    );
    expect(nombreArchivoReporte("", "2026-10-01", "2026-10-02")).toBe(
      "reporte-objetivo-2026-10-01_2026-10-02.pdf",
    );
  });
});
