import { describe, expect, it } from "vitest";

import {
  aclararParaFondoOscuro,
  colorSobre,
  esHexValido,
  evaluarPrimario,
  luminanciaRelativa,
  razonContraste,
  validarParDeColores,
} from "./contraste";

describe("esHexValido", () => {
  it("acepta #RRGGBB en cualquier caja", () => {
    expect(esHexValido("#1e3a5f")).toBe(true);
    expect(esHexValido("#1E3A5F")).toBe(true);
  });

  it("rechaza formatos que no son #RRGGBB", () => {
    for (const malo of ["1e3a5f", "#fff", "#12345", "#GGGGGG", "red", ""]) {
      expect(esHexValido(malo)).toBe(false);
    }
  });

  it("rechaza intentos de inyectar CSS", () => {
    expect(esHexValido("#000000;}body{display:none")).toBe(false);
    expect(esHexValido("#000000\n")).toBe(false);
  });
});

describe("luminanciaRelativa (WCAG 2.x)", () => {
  it("negro es 0 y blanco es 1", () => {
    expect(luminanciaRelativa("#000000")).toBe(0);
    expect(luminanciaRelativa("#ffffff")).toBe(1);
  });

  it("un gris medio sigue la curva sRGB (no el promedio lineal)", () => {
    expect(luminanciaRelativa("#808080")).toBeCloseTo(0.2159, 3);
  });

  it("pesa el verde mas que el rojo y el azul", () => {
    expect(luminanciaRelativa("#00ff00")).toBeCloseTo(0.7152, 4);
    expect(luminanciaRelativa("#ff0000")).toBeCloseTo(0.2126, 4);
    expect(luminanciaRelativa("#0000ff")).toBeCloseTo(0.0722, 4);
  });
});

describe("razonContraste", () => {
  it("blanco sobre negro es 21:1", () => {
    expect(razonContraste("#ffffff", "#000000")).toBeCloseTo(21, 5);
  });

  it("es simetrica y 1:1 para el mismo color", () => {
    expect(razonContraste("#1e3a5f", "#ffffff")).toBeCloseTo(
      razonContraste("#ffffff", "#1e3a5f"),
      10,
    );
    expect(razonContraste("#336699", "#336699")).toBe(1);
  });

  it("coincide con un valor de referencia conocido (#777 sobre blanco = 4.48)", () => {
    expect(razonContraste("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  });
});

describe("colorSobre (foreground automatico)", () => {
  it("elige blanco sobre fondos oscuros", () => {
    expect(colorSobre("#1e3a5f")).toBe("#ffffff");
    expect(colorSobre("#000000")).toBe("#ffffff");
  });

  it("elige negro sobre fondos claros", () => {
    expect(colorSobre("#fde68a")).toBe("#000000");
    expect(colorSobre("#ffffff")).toBe("#000000");
  });

  it("amarillo/ambar medio lleva negro (mayor contraste que blanco)", () => {
    expect(colorSobre("#d97706")).toBe("#000000");
  });

  it("siempre alcanza AA (4.5:1) con el color elegido", () => {
    for (const hex of ["#777777", "#767676", "#0066cc", "#e11d48", "#16a34a"]) {
      expect(razonContraste(hex, colorSobre(hex))).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("validarParDeColores (regla: texto >= 4.5:1)", () => {
  it("rechaza un par por debajo de 4.5:1", () => {
    const r = validarParDeColores("#777777", "#888888");
    expect(r.ok).toBe(false);
    expect(r.ratio).toBeLessThan(4.5);
  });

  it("acepta exactamente en el limite y por encima", () => {
    expect(validarParDeColores("#000000", "#ffffff").ok).toBe(true);
    expect(validarParDeColores("#767676", "#ffffff").ok).toBe(true);
    expect(validarParDeColores("#777777", "#ffffff").ok).toBe(false);
  });

  it("el limite es inclusivo: un par que da justo el minimo pasa", () => {
    const justo = razonContraste("#336699", "#ffffff");
    expect(validarParDeColores("#336699", "#ffffff", justo).ok).toBe(true);
    expect(validarParDeColores("#336699", "#ffffff", justo + 0.001).ok).toBe(
      false,
    );
  });
});

describe("evaluarPrimario", () => {
  it("el azul marino por defecto es valido, con foreground blanco", () => {
    const e = evaluarPrimario("#1e3a5f");
    expect(e.ok).toBe(true);
    expect(e.foreground).toBe("#ffffff");
    expect(e.ratioForeground).toBeGreaterThan(9);
    expect(e.motivos).toEqual([]);
  });

  it("rechaza un primario muy claro: se pierde sobre el fondo de la app", () => {
    const e = evaluarPrimario("#fde68a");
    expect(e.ok).toBe(false);
    expect(e.motivos.join(" ")).toMatch(/claro|fondo/i);
  });

  it("rechaza blanco puro", () => {
    expect(evaluarPrimario("#ffffff").ok).toBe(false);
  });

  it("acepta colores medios con texto legible", () => {
    expect(evaluarPrimario("#0066cc").ok).toBe(true);
    expect(evaluarPrimario("#b91c1c").ok).toBe(true);
  });

  it("un hex invalido no es valido y lo dice", () => {
    const e = evaluarPrimario("azul");
    expect(e.ok).toBe(false);
    expect(e.motivos[0]).toMatch(/formato|#RRGGBB/i);
  });
});

describe("aclararParaFondoOscuro", () => {
  const FONDO = "#0a111e";

  it("sube la luminosidad de un azul marino hasta 4.5:1 sobre el fondo oscuro", () => {
    const claro = aclararParaFondoOscuro("#1e3a5f", FONDO);
    expect(razonContraste(claro, FONDO)).toBeGreaterThanOrEqual(4.5);
    expect(claro).not.toBe("#1e3a5f");
  });

  it("no toca un color que ya contrasta", () => {
    expect(aclararParaFondoOscuro("#8db4e8", FONDO)).toBe("#8db4e8");
  });

  it("conserva el tono: no vuelve gris el color", () => {
    const claro = aclararParaFondoOscuro("#b91c1c", FONDO);
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(claro.slice(i, i + 2), 16));
    expect(r).toBeGreaterThan(g);
    expect(r).toBeGreaterThan(b);
  });
});
