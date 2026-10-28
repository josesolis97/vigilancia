import { afterEach, describe, expect, it } from "vitest";

import {
  clientePorUsuario,
  clienteServicio,
  EMPRESA_X,
  EMPRESA_Y,
  USUARIOS,
} from "./helpers";

const servicio = clienteServicio();
const creados: string[] = [];

async function crearUsuarioAuth(): Promise<string> {
  const { data, error } = await servicio.auth.admin.createUser({
    email: `tmp.${crypto.randomUUID()}@test.local`,
    password: "password123",
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(error?.message);
  creados.push(data.user.id);
  return data.user.id;
}

afterEach(async () => {
  while (creados.length) {
    await servicio.auth.admin.deleteUser(creados.pop()!);
  }
});

describe("proteccion de perfil (R1.2, R1.3)", () => {
  it("guardia no puede cambiar su propio rol", async () => {
    const guardia = await clientePorUsuario("guardia_x");
    const { error } = await guardia
      .from("perfil")
      .update({ rol: "admin" })
      .eq("id", USUARIOS.guardia_x.id);
    expect(error).not.toBeNull();
  });

  it("guardia no puede cambiar su empresa_id", async () => {
    const guardia = await clientePorUsuario("guardia_x");
    const { error } = await guardia
      .from("perfil")
      .update({ empresa_id: EMPRESA_Y })
      .eq("id", USUARIOS.guardia_x.id);
    expect(error).not.toBeNull();
  });

  it("guardia no puede reactivarse/desactivarse (activo)", async () => {
    const guardia = await clientePorUsuario("guardia_x");
    const { error } = await guardia
      .from("perfil")
      .update({ activo: false })
      .eq("id", USUARIOS.guardia_x.id);
    expect(error).not.toBeNull();
  });

  it("guardia si puede editar su nombre", async () => {
    const guardia = await clientePorUsuario("guardia_x");
    const { data, error } = await guardia
      .from("perfil")
      .update({ nombre: "Guardia Uno" })
      .eq("id", USUARIOS.guardia_x.id)
      .select();
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
  });

  it("admin no puede cambiar su propio rol", async () => {
    const admin = await clientePorUsuario("admin_x");
    const { error } = await admin
      .from("perfil")
      .update({ rol: "guardia" })
      .eq("id", USUARIOS.admin_x.id);
    expect(error).not.toBeNull();
  });

  it("admin no puede mover un perfil a otra empresa", async () => {
    const admin = await clientePorUsuario("admin_x");
    const { error } = await admin
      .from("perfil")
      .update({ empresa_id: EMPRESA_Y })
      .eq("id", USUARIOS.guardia_x.id);
    expect(error).not.toBeNull();
  });

  it("INSERT de perfil con otra empresa_id es rechazado (WITH CHECK)", async () => {
    const id = await crearUsuarioAuth();
    const admin = await clientePorUsuario("admin_x");
    const { error } = await admin
      .from("perfil")
      .insert({ id, empresa_id: EMPRESA_Y, rol: "guardia", nombre: "Intruso" });
    expect(error?.code).toBe("42501");
  });

  it("admin si puede crear perfiles en su empresa", async () => {
    const id = await crearUsuarioAuth();
    const admin = await clientePorUsuario("admin_x");
    const { error } = await admin
      .from("perfil")
      .insert({ id, empresa_id: EMPRESA_X, rol: "guardia", nombre: "Nuevo" });
    expect(error).toBeNull();
  });

  it("guardia no puede crear perfiles", async () => {
    const id = await crearUsuarioAuth();
    const guardia = await clientePorUsuario("guardia_x");
    const { error } = await guardia
      .from("perfil")
      .insert({ id, empresa_id: EMPRESA_X, rol: "admin", nombre: "Escalada" });
    expect(error?.code).toBe("42501");
  });
});
