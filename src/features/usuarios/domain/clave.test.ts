import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  ALFABETO_CLAVE,
  evaluarClave,
  generarClaveTemporal,
  LARGO_CLAVE_TEMPORAL,
  validarCambioDeClave,
} from "./clave";

const aleatorio = (n: number) => new Uint8Array(randomBytes(n));

describe("evaluarClave (reglas de fortaleza)", () => {
  it("acepta una clave fuerte", () => {
    expect(evaluarClave("Tr3s-Gatos-Azules")).toEqual({ ok: true });
  });

  it.each([
    ["corta", "Ab1xyzxyz", "al menos 10"],
    ["sin mayuscula", "abcdefghi1jk", "mayúscula"],
    ["sin minuscula", "ABCDEFGHI1JK", "minúscula"],
    ["sin numero", "Abcdefghijkl", "número"],
  ])("rechaza clave %s", (_n, clave, texto) => {
    const r = evaluarClave(clave);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivos.join(" ")).toContain(texto);
  });

  it("acepta exactamente 10 caracteres y rechaza mas de 72 (limite de bcrypt)", () => {
    expect(evaluarClave("Abcdefgh1j").ok).toBe(true);
    expect(evaluarClave(`Ab1${"x".repeat(69)}`).ok).toBe(true); // 72
    expect(evaluarClave(`Ab1${"x".repeat(70)}`).ok).toBe(false); // 73
  });

  it("rechaza claves obvias aunque cumplan las clases", () => {
    expect(evaluarClave("Password123").ok).toBe(false);
    expect(evaluarClave("Contraseña123").ok).toBe(false);
    expect(evaluarClave("Abc123456xyz").ok).toBe(false);
  });

  it("acumula todos los motivos", () => {
    const r = evaluarClave("abc");
    expect(!r.ok && r.motivos.length).toBe(3); // largo, mayuscula, numero
  });
});

describe("validarCambioDeClave", () => {
  const buena = {
    actual: "Temporal-2468",
    nueva: "Nueva-Clave-9753",
    confirmacion: "Nueva-Clave-9753",
  };

  it("acepta un cambio valido", () => {
    expect(validarCambioDeClave(buena)).toEqual({
      ok: true,
      valor: { actual: buena.actual, nueva: buena.nueva },
    });
  });

  it("exige la clave actual", () => {
    const r = validarCambioDeClave({ ...buena, actual: "" });
    expect(!r.ok && r.errores.actual).toBeDefined();
  });

  it("la nueva debe cumplir las reglas", () => {
    const r = validarCambioDeClave({
      ...buena,
      nueva: "corta",
      confirmacion: "corta",
    });
    expect(!r.ok && r.errores.nueva).toBeDefined();
  });

  it("la confirmacion debe coincidir", () => {
    const r = validarCambioDeClave({ ...buena, confirmacion: "otra" });
    expect(!r.ok && r.errores.confirmacion).toBeDefined();
  });

  it("la nueva no puede ser igual a la actual", () => {
    const r = validarCambioDeClave({
      actual: "Nueva-Clave-9753",
      nueva: "Nueva-Clave-9753",
      confirmacion: "Nueva-Clave-9753",
    });
    expect(!r.ok && r.errores.nueva).toMatch(/distinta/);
  });

  it("no recorta espacios de las claves", () => {
    const r = validarCambioDeClave({
      ...buena,
      nueva: " Nueva-Clave-9753",
      confirmacion: " Nueva-Clave-9753",
    });
    expect(r.ok && r.valor.nueva).toBe(" Nueva-Clave-9753");
  });
});

describe("generarClaveTemporal", () => {
  it("tiene el largo configurado y solo caracteres del alfabeto", () => {
    const c = generarClaveTemporal(aleatorio);
    expect(c).toHaveLength(LARGO_CLAVE_TEMPORAL);
    for (const ch of c) expect(ALFABETO_CLAVE).toContain(ch);
  });

  it("siempre cumple las reglas de fortaleza", () => {
    for (let i = 0; i < 300; i++) {
      expect(evaluarClave(generarClaveTemporal(aleatorio)).ok).toBe(true);
    }
  });

  it("no usa caracteres ambiguos (0 O 1 l I)", () => {
    expect(ALFABETO_CLAVE).not.toMatch(/[0O1lI]/);
  });

  it("es distinta en cada llamada", () => {
    const set = new Set(
      Array.from({ length: 50 }, () => generarClaveTemporal(aleatorio)),
    );
    expect(set.size).toBe(50);
  });

  it("descarta bytes sesgados (muestreo por rechazo): bytes altos no se usan", () => {
    // 255 siempre se rechaza (255 >= limite). Despues entran bytes validos 0,1,2...
    let llamadas = 0;
    const fuente = (n: number) => {
      llamadas++;
      const out = new Uint8Array(n);
      out.fill(llamadas === 1 ? 255 : 0);
      return out;
    };
    const c = generarClaveTemporal(fuente);
    expect(llamadas).toBeGreaterThan(1);
    expect(c).toHaveLength(LARGO_CLAVE_TEMPORAL);
  });

  it("garantiza una clase de cada tipo aun con una fuente degenerada", () => {
    const c = generarClaveTemporal((n) => new Uint8Array(n).fill(0));
    expect(evaluarClave(c).ok).toBe(true);
  });
});
