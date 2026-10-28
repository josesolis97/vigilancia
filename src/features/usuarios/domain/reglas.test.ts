import { describe, expect, it } from "vitest";

import { filtrarUsuarios, validarCambioDeUsuario } from "./reglas";

const ADMIN = "aaaaaaaa-0000-0000-0000-000000000003";
const OTRO = "aaaaaaaa-0000-0000-0000-000000000001";

describe("validarCambioDeUsuario (un admin no se degrada ni se desactiva)", () => {
  const base = { actorId: ADMIN, objetivoId: OTRO, rolActual: "guardia" };

  it("permite cambiar a otro usuario", () => {
    expect(
      validarCambioDeUsuario({ ...base, nuevoRol: "supervisor" }),
    ).toBeNull();
    expect(validarCambioDeUsuario({ ...base, desactivar: true })).toBeNull();
  });

  it("un admin no puede cambiarse el rol a si mismo", () => {
    expect(
      validarCambioDeUsuario({
        actorId: ADMIN,
        objetivoId: ADMIN,
        rolActual: "admin",
        nuevoRol: "supervisor",
      }),
    ).toBe("rol_propio");
  });

  it("puede reafirmar su propio rol (sin cambio)", () => {
    expect(
      validarCambioDeUsuario({
        actorId: ADMIN,
        objetivoId: ADMIN,
        rolActual: "admin",
        nuevoRol: "admin",
      }),
    ).toBeNull();
  });

  it("sin ningun cambio pedido sobre si mismo no hay motivo de rechazo", () => {
    expect(
      validarCambioDeUsuario({
        actorId: ADMIN,
        objetivoId: ADMIN,
        rolActual: "admin",
      }),
    ).toBeNull();
  });

  it("un admin no puede desactivarse a si mismo", () => {
    expect(
      validarCambioDeUsuario({
        actorId: ADMIN,
        objetivoId: ADMIN,
        rolActual: "admin",
        desactivar: true,
      }),
    ).toBe("desactivacion_propia");
  });

  it("si pide ambas cosas, informa la desactivacion", () => {
    expect(
      validarCambioDeUsuario({
        actorId: ADMIN,
        objetivoId: ADMIN,
        rolActual: "admin",
        nuevoRol: "guardia",
        desactivar: true,
      }),
    ).toBe("desactivacion_propia");
  });
});

describe("filtrarUsuarios", () => {
  const usuarios = [
    { id: "1", nombre: "Ana Pérez", email: "ana@x.com", rol: "guardia" },
    { id: "2", nombre: "Beto", email: "beto.ramos@x.com", rol: "supervisor" },
    { id: "3", nombre: "Carla", email: "carla@x.com", rol: "admin" },
    { id: "4", nombre: "Álvaro", email: "alvaro@x.com", rol: "guardia" },
  ];

  it("sin filtros devuelve todos", () => {
    expect(filtrarUsuarios(usuarios, { texto: "", rol: "todos" })).toHaveLength(
      4,
    );
  });

  it("busca por nombre o email sin distinguir mayusculas ni tildes", () => {
    expect(
      filtrarUsuarios(usuarios, { texto: "perez", rol: "todos" }).map(
        (u) => u.id,
      ),
    ).toEqual(["1"]);
    expect(
      filtrarUsuarios(usuarios, { texto: "RAMOS", rol: "todos" }).map(
        (u) => u.id,
      ),
    ).toEqual(["2"]);
    expect(
      filtrarUsuarios(usuarios, { texto: "alvaro", rol: "todos" }).map(
        (u) => u.id,
      ),
    ).toEqual(["4"]);
  });

  it("filtra por rol", () => {
    expect(
      filtrarUsuarios(usuarios, { texto: "", rol: "guardia" }).map((u) => u.id),
    ).toEqual(["1", "4"]);
  });

  it("combina texto y rol", () => {
    expect(
      filtrarUsuarios(usuarios, { texto: "al", rol: "guardia" }).map(
        (u) => u.id,
      ),
    ).toEqual(["4"]);
  });

  it("ignora espacios alrededor del texto", () => {
    expect(
      filtrarUsuarios(usuarios, { texto: "  carla ", rol: "todos" }),
    ).toHaveLength(1);
  });
});
