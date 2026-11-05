import { randomBytes } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  ALFABETO_CLAVE,
  evaluarClave,
  generarClaveTemporal,
  LARGO_CLAVE_TEMPORAL,
  validarCambioDeClave,
  validarClaveNueva,
} from "./clave";

const aleatorio = (n: number) => new Uint8Array(randomBytes(n));

/** Errores de un resultado que DEBE ser invalido (falla si resulta valido). */
function erroresDe(r: ReturnType<typeof validarCambioDeClave>) {
  if (r.ok) throw new Error("se esperaba un resultado invalido");
  return r.errores;
}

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
    expect(erroresDe(r).actual).toBeDefined();
  });

  it("la nueva debe cumplir las reglas", () => {
    const r = validarCambioDeClave({
      ...buena,
      nueva: "corta",
      confirmacion: "corta",
    });
    expect(erroresDe(r).nueva).toBeDefined();
  });

  it("la confirmacion debe coincidir", () => {
    const r = validarCambioDeClave({ ...buena, confirmacion: "otra" });
    expect(erroresDe(r).confirmacion).toBeDefined();
  });

  it("la nueva no puede ser igual a la actual", () => {
    const r = validarCambioDeClave({
      actual: "Nueva-Clave-9753",
      nueva: "Nueva-Clave-9753",
      confirmacion: "Nueva-Clave-9753",
    });
    expect(erroresDe(r).nueva).toMatch(/distinta/);
  });

  it("no recorta espacios de la clave actual", () => {
    const r = validarCambioDeClave({ ...buena, actual: " Temporal-2468 " });
    expect(r.ok && r.valor.actual).toBe(" Temporal-2468 ");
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

describe("validarClaveNueva", () => {
  it("acepta una clave fuerte confirmada", () => {
    expect(
      validarClaveNueva({
        nueva: "Faro7Montes9",
        confirmacion: "Faro7Montes9",
      }),
    ).toEqual({ ok: true, valor: { nueva: "Faro7Montes9" } });
  });

  it("rechaza una clave debil y la confirmacion distinta", () => {
    const r = validarClaveNueva({ nueva: "corta", confirmacion: "otra" });
    if (r.ok) throw new Error("se esperaba un resultado invalido");
    expect(Object.keys(r.errores).sort()).toEqual(["confirmacion", "nueva"]);
  });
});

describe("generarClaveTemporal", () => {
  it("tiene el largo configurado y solo caracteres del alfabeto", () => {
    const c = generarClaveTemporal(aleatorio);
    expect(c).toHaveLength(16);
    expect(LARGO_CLAVE_TEMPORAL).toBe(16);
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

  it("descarta los bytes que sesgarian el resultado (255 se rechaza)", () => {
    // Cada lote de 16 bytes empieza con 255 (>= limite): hay que saltearlo y usar el 0 siguiente.
    const fuente = (n: number) => {
      const out = new Uint8Array(n);
      out[0] = 255;
      return out;
    };
    const c = generarClaveTemporal(fuente);
    expect([...c].every((ch) => "Aa29".includes(ch))).toBe(true);
  });

  it("el limite del muestreo es exclusivo: un byte igual al limite tambien se rechaza", () => {
    // 228 = 4 * 57 es el limite del alfabeto completo: se rechaza y se usa el 5 siguiente ('F').
    const fuente = (n: number) => {
      const out = new Uint8Array(n).fill(5);
      out[0] = 228;
      return out;
    };
    const c = generarClaveTemporal(fuente);
    expect([...c].filter((ch) => ch === "F")).toHaveLength(13);
  });

  it("mezcla las posiciones: las clases garantizadas no quedan siempre al principio", () => {
    const primeros = Array.from(
      { length: 100 },
      () => generarClaveTemporal(aleatorio)[0],
    );
    expect(primeros.every((ch) => /[A-Z]/.test(ch))).toBe(false);
  });

  it("garantiza una clase de cada tipo aun con una fuente degenerada", () => {
    const c = generarClaveTemporal((n) => new Uint8Array(n).fill(0));
    expect(evaluarClave(c).ok).toBe(true);
  });
});
