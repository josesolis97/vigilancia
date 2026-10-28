import { describe, expect, it } from "vitest";

import { cssDeMarca, variablesDeMarca, type MarcaConfig } from "./tema";

const VACIA: MarcaConfig = {
  nombreVisible: null,
  logoPath: null,
  colorPrimario: null,
  colorAcento: null,
};

describe("variablesDeMarca", () => {
  it("sin configuracion no sobreescribe nada (queda el tema por defecto)", () => {
    expect(variablesDeMarca(VACIA)).toEqual({ claro: {}, oscuro: {} });
    expect(cssDeMarca(VACIA)).toBe("");
    expect(cssDeMarca(null)).toBe("");
  });

  it("el primario fija primary, su foreground automatico, ring y sidebar", () => {
    const { claro } = variablesDeMarca({ ...VACIA, colorPrimario: "#0066cc" });
    expect(claro["--primary"]).toBe("#0066cc");
    expect(claro["--primary-foreground"]).toBe("#ffffff");
    expect(claro["--ring"]).toBe("#0066cc");
    expect(claro["--sidebar-primary"]).toBe("#0066cc");
    expect(claro["--sidebar-primary-foreground"]).toBe("#ffffff");
  });

  it("en modo oscuro aclara el primario para que contraste con el fondo", () => {
    const { oscuro } = variablesDeMarca({ ...VACIA, colorPrimario: "#1e3a5f" });
    expect(oscuro["--primary"]).not.toBe("#1e3a5f");
    expect(oscuro["--primary-foreground"]).toBe("#000000");
  });

  it("el acento fija acento y su foreground automatico", () => {
    const { claro, oscuro } = variablesDeMarca({
      ...VACIA,
      colorAcento: "#d97706",
    });
    expect(claro["--acento"]).toBe("#d97706");
    expect(claro["--acento-foreground"]).toBe("#000000");
    expect(oscuro["--acento"]).toBe("#d97706");
  });

  it("ignora un primario que no pasa la evaluacion (queda el por defecto)", () => {
    const { claro, oscuro } = variablesDeMarca({
      ...VACIA,
      colorPrimario: "#fde68a",
    });
    expect(claro).toEqual({});
    expect(oscuro).toEqual({});
  });

  it("ignora valores que no son #RRGGBB (no inyecta CSS)", () => {
    const css = cssDeMarca({
      ...VACIA,
      colorPrimario: "red;}body{display:none",
      colorAcento: "url(javascript:alert(1))",
    });
    expect(css).toBe("");
  });
});

describe("cssDeMarca", () => {
  it("genera reglas :root y .dark con solo declaraciones de variables", () => {
    const css = cssDeMarca({
      ...VACIA,
      colorPrimario: "#0066cc",
      colorAcento: "#d97706",
    });
    expect(css).toMatch(/^:root\{[^{}]*\}\.dark\{[^{}]*\}$/);
    expect(css).toContain("--primary:#0066cc;");
    expect(css).toContain("--acento:#d97706;");
  });
});
