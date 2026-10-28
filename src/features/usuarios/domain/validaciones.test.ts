import { describe, expect, it } from "vitest";

import {
  normalizarEmail,
  validarEdicionUsuario,
  validarNuevoUsuario,
} from "./validaciones";

const OBJ_A = "bbbbbbbb-0000-0000-0000-000000000001";
const OBJ_B = "bbbbbbbb-0000-0000-0000-000000000002";

describe("normalizarEmail", () => {
  it("recorta espacios y pasa a minusculas", () => {
    expect(normalizarEmail("  Ana.Perez@Empresa.COM ")).toBe(
      "ana.perez@empresa.com",
    );
  });

  it.each([
    "",
    "sin-arroba",
    "a@b",
    "a@@b.com",
    "a b@c.com",
    "@c.com",
    "a@.com",
    "a@c..com",
    "a@c.com.",
    "a@-c.com",
    "a@c.d",
    "a@bb",
    "a@b.com@c.com",
    "a@c.c0m",
    "a@c-.com",
    ".a@c.com",
    "a.@c.com",
    "a..b@c.com",
    "a@c.com b@c.com",
    "a(b@c.com",
  ])("rechaza %j", (e) => {
    expect(normalizarEmail(e)).toBeNull();
  });

  it("rechaza emails de mas de 254 caracteres", () => {
    expect(normalizarEmail(`${"a".repeat(250)}@x.co`)).toBeNull();
    expect(normalizarEmail(`${"a".repeat(60)}@x.co`)).not.toBeNull();
    expect(normalizarEmail(`${"a".repeat(249)}@x.co`)).not.toBeNull(); // 254
  });

  it("acepta + y subdominios", () => {
    expect(normalizarEmail("a+b@mail.empresa.com.ar")).toBe(
      "a+b@mail.empresa.com.ar",
    );
  });
});

describe("validarNuevoUsuario", () => {
  const base = {
    email: "Nuevo@Empresa.com",
    nombre: "  Ana Perez ",
    rol: "guardia",
    objetivos: [OBJ_A, OBJ_B],
  };

  it("normaliza y acepta un guardia con objetivos", () => {
    const r = validarNuevoUsuario(base);
    expect(r).toEqual({
      ok: true,
      valor: {
        email: "nuevo@empresa.com",
        nombre: "Ana Perez",
        rol: "guardia",
        objetivoIds: [OBJ_A, OBJ_B],
      },
    });
  });

  it("un guardia puede crearse sin objetivos", () => {
    const r = validarNuevoUsuario({ ...base, objetivos: [] });
    expect(r.ok).toBe(true);
  });

  it("supervisor y admin no llevan objetivos (se descartan)", () => {
    for (const rol of ["supervisor", "admin"]) {
      const r = validarNuevoUsuario({ ...base, rol });
      expect(r.ok && r.valor.objetivoIds).toEqual([]);
      expect(r.ok && r.valor.rol).toBe(rol);
    }
  });

  it("elimina objetivos duplicados", () => {
    const r = validarNuevoUsuario({ ...base, objetivos: [OBJ_A, OBJ_A] });
    expect(r.ok && r.valor.objetivoIds).toEqual([OBJ_A]);
  });

  it("reporta email, nombre y rol invalidos a la vez", () => {
    const r = validarNuevoUsuario({
      email: "x",
      nombre: " ",
      rol: "root",
      objetivos: [],
    });
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(Object.keys(r.errores).sort()).toEqual(["email", "nombre", "rol"]);
  });

  it("rechaza nombres de menos de 2 o mas de 80 caracteres", () => {
    expect(validarNuevoUsuario({ ...base, nombre: "A" }).ok).toBe(false);
    expect(validarNuevoUsuario({ ...base, nombre: "AB" }).ok).toBe(true);
    expect(validarNuevoUsuario({ ...base, nombre: "a".repeat(80) }).ok).toBe(
      true,
    );
    expect(validarNuevoUsuario({ ...base, nombre: "a".repeat(81) }).ok).toBe(
      false,
    );
  });

  it("un id invalido entre validos invalida todo; los UUID se normalizan a minusculas", () => {
    const mezcla = validarNuevoUsuario({ ...base, objetivos: [OBJ_A, "x"] });
    expect(mezcla.ok).toBe(false);
    const mayus = validarNuevoUsuario({
      ...base,
      objetivos: [OBJ_A.toUpperCase()],
    });
    expect(mayus.ok && mayus.valor.objetivoIds).toEqual([OBJ_A]);
  });

  it("rechaza ids de objetivo que no son UUID", () => {
    const r = validarNuevoUsuario({ ...base, objetivos: ["no-es-uuid"] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.objetivos).toBeDefined();
  });

  it("ignora valores no string en el rol", () => {
    expect(validarNuevoUsuario({ ...base, rol: undefined }).ok).toBe(false);
  });
});

describe("validarEdicionUsuario", () => {
  it("acepta nombre, rol y objetivos", () => {
    const r = validarEdicionUsuario({
      nombre: " Juan ",
      rol: "guardia",
      objetivos: [OBJ_A],
    });
    expect(r).toEqual({
      ok: true,
      valor: { nombre: "Juan", rol: "guardia", objetivoIds: [OBJ_A] },
    });
  });

  it("no acepta cambiar de empresa ni de email: ni los lee", () => {
    const r = validarEdicionUsuario({
      nombre: "Juan",
      rol: "admin",
      objetivos: [],
      empresa_id: "x",
      email: "otro@x.com",
    } as never);
    expect(r.ok && Object.keys(r.valor).sort()).toEqual([
      "nombre",
      "objetivoIds",
      "rol",
    ]);
  });

  it("rechaza rol invalido y nombre vacio", () => {
    const r = validarEdicionUsuario({ nombre: "", rol: "dios", objetivos: [] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errores).sort()).toEqual(["nombre", "rol"]);
  });

  it("rechaza ids de objetivo invalidos aunque nombre y rol esten bien", () => {
    const r = validarEdicionUsuario({
      nombre: "Juan",
      rol: "guardia",
      objetivos: ["no-es-uuid"],
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errores)).toEqual(["objetivos"]);
  });

  it("al pasar a supervisor/admin los objetivos quedan vacios", () => {
    const r = validarEdicionUsuario({
      nombre: "Juan",
      rol: "supervisor",
      objetivos: [OBJ_A],
    });
    expect(r.ok && r.valor.objetivoIds).toEqual([]);
  });
});
