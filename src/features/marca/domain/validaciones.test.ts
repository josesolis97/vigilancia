import { describe, expect, it } from "vitest";

import { urlPublicaLogo, validarLogo, validarMarca } from "./validaciones";

describe("validarMarca", () => {
  it("campos vacios significan 'usar el valor por defecto' (null)", () => {
    const r = validarMarca({
      nombre_visible: "  ",
      color_primario: "",
      color_acento: "",
    });
    expect(r).toEqual({
      ok: true,
      valor: { nombreVisible: null, colorPrimario: null, colorAcento: null },
    });
  });

  it("normaliza: recorta el nombre y pasa los colores a minuscula", () => {
    const r = validarMarca({
      nombre_visible: "  Cas Seguridad ",
      color_primario: "#1E3A5F",
      color_acento: "#D97706",
    });
    expect(r).toEqual({
      ok: true,
      valor: {
        nombreVisible: "Cas Seguridad",
        colorPrimario: "#1e3a5f",
        colorAcento: "#d97706",
      },
    });
  });

  it("rechaza un nombre de mas de 80 caracteres", () => {
    const r = validarMarca({ nombre_visible: "x".repeat(81) });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.nombre_visible).toMatch(/80/);
  });

  it("rechaza colores con formato invalido", () => {
    const r = validarMarca({ color_primario: "azul", color_acento: "#12" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errores.color_primario).toMatch(/#RRGGBB/);
      expect(r.errores.color_acento).toMatch(/#RRGGBB/);
    }
  });

  it("rechaza un primario con poco contraste y explica por que", () => {
    const r = validarMarca({ color_primario: "#fde68a" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.color_primario).toMatch(/claro|contraste/i);
  });

  it("el acento solo exige formato valido", () => {
    expect(validarMarca({ color_acento: "#fde68a" }).ok).toBe(true);
  });
});

describe("validarLogo", () => {
  it("acepta png, jpeg y webp de hasta 512 KB y da la extension", () => {
    expect(validarLogo({ tipo: "image/png", tamano: 1000 })).toEqual({
      ok: true,
      extension: "png",
    });
    expect(validarLogo({ tipo: "image/jpeg", tamano: 512 * 1024 })).toEqual({
      ok: true,
      extension: "jpg",
    });
    expect(validarLogo({ tipo: "image/webp", tamano: 1 })).toEqual({
      ok: true,
      extension: "webp",
    });
  });

  it("rechaza svg y otros tipos", () => {
    for (const tipo of ["image/svg+xml", "text/html", "application/pdf", ""]) {
      expect(validarLogo({ tipo, tamano: 100 }).ok).toBe(false);
    }
  });

  it("rechaza mas de 512 KB y archivos vacios", () => {
    expect(validarLogo({ tipo: "image/png", tamano: 512 * 1024 + 1 }).ok).toBe(
      false,
    );
    expect(validarLogo({ tipo: "image/png", tamano: 0 }).ok).toBe(false);
  });
});

describe("urlPublicaLogo", () => {
  it("arma la URL publica de Storage", () => {
    expect(urlPublicaLogo("http://127.0.0.1:54321", "e1/logo-a.png")).toBe(
      "http://127.0.0.1:54321/storage/v1/object/public/marca/e1/logo-a.png",
    );
  });

  it("sin ruta no hay URL", () => {
    expect(urlPublicaLogo("http://x", null)).toBeNull();
  });
});
