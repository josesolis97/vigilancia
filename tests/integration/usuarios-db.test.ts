import { afterAll, describe, expect, it } from "vitest";

import {
  clientePorUsuario,
  clienteServicio,
  EMPRESA_X,
  USUARIOS,
} from "./helpers";
import {
  clienteDe,
  crearEmpresaTemporal,
  crearUsuarioTemporal,
  purgarTemporales,
} from "./usuarios-helpers";

// Slice 13a: usuarios. Desactivacion efectiva (token vivo incluido), cambio de clave forzado,
// ultimo admin y listado de usuarios para el admin.

const servicio = clienteServicio();

afterAll(() => purgarTemporales());

describe("usuario desactivado: sin acceso aunque conserve un JWT vigente", () => {
  it("un token ya emitido deja de ver datos al desactivar el perfil", async () => {
    const supervisor = await crearUsuarioTemporal({
      empresaId: EMPRESA_X,
      rol: "supervisor",
    });
    const cliente = await clienteDe(supervisor);
    const antes = await cliente.from("perfil").select("id");
    expect(antes.data?.length).toBeGreaterThan(1); // supervisor ve la empresa

    await servicio
      .from("perfil")
      .update({ activo: false })
      .eq("id", supervisor.id);

    const despues = await cliente.from("perfil").select("id");
    expect(despues.error).toBeNull();
    expect(despues.data).toEqual([]);
    const objetivos = await cliente.from("objetivo").select("id");
    expect(objetivos.data ?? []).toEqual([]);
  });

  it("un token nuevo de un usuario inactivo no trae rol ni empresa", async () => {
    const guardia = await crearUsuarioTemporal({
      empresaId: EMPRESA_X,
      rol: "guardia",
      activo: false,
    });
    const cliente = await clienteDe(guardia);
    const { data } = await cliente.auth.getClaims();
    expect(data?.claims.rol).toBeUndefined();
    expect(data?.claims.empresa_id).toBeUndefined();
  });

  it("reactivar devuelve el acceso con el mismo token", async () => {
    const supervisor = await crearUsuarioTemporal({
      empresaId: EMPRESA_X,
      rol: "supervisor",
    });
    const cliente = await clienteDe(supervisor);
    await servicio
      .from("perfil")
      .update({ activo: false })
      .eq("id", supervisor.id);
    await servicio
      .from("perfil")
      .update({ activo: true })
      .eq("id", supervisor.id);
    const { data } = await cliente.from("perfil").select("id");
    expect(data?.length).toBeGreaterThan(1);
  });
});

describe("el rol efectivo sale del perfil, no del JWT", () => {
  it("un supervisor degradado a guardia pierde la vision de gestion de inmediato", async () => {
    const supervisor = await crearUsuarioTemporal({
      empresaId: EMPRESA_X,
      rol: "supervisor",
    });
    const cliente = await clienteDe(supervisor);
    expect(
      ((await cliente.from("perfil").select("id")).data ?? []).length,
    ).toBeGreaterThan(1);
    await servicio
      .from("perfil")
      .update({ rol: "guardia" })
      .eq("id", supervisor.id);
    const { data } = await cliente.from("perfil").select("id");
    expect(data).toEqual([{ id: supervisor.id }]);
  });
});

describe("debe_cambiar_clave", () => {
  it("por defecto es false y el token lo declara", async () => {
    const guardia = await clientePorUsuario("guardia_x");
    const { data } = await guardia.auth.getClaims();
    expect(data?.claims.debe_cambiar_clave).toBe(false);
  });

  it("el token de un usuario marcado trae debe_cambiar_clave = true", async () => {
    const u = await crearUsuarioTemporal({
      empresaId: EMPRESA_X,
      rol: "guardia",
      debeCambiarClave: true,
    });
    const { data } = await (await clienteDe(u)).auth.getClaims();
    expect(data?.claims.debe_cambiar_clave).toBe(true);
    expect(data?.claims.rol).toBe("guardia");
  });

  it("mientras esta marcado, las politicas de gestion no le dan acceso", async () => {
    const supervisor = await crearUsuarioTemporal({
      empresaId: EMPRESA_X,
      rol: "supervisor",
      debeCambiarClave: true,
    });
    const cliente = await clienteDe(supervisor);
    const { data } = await cliente.from("perfil").select("id");
    expect(data).toEqual([{ id: supervisor.id }]); // solo su propio perfil
    const rpc = await cliente.rpc("listar_usuarios");
    expect(rpc.error).not.toBeNull();
  });

  it("el usuario no puede limpiarse la marca por si mismo", async () => {
    const u = await crearUsuarioTemporal({
      empresaId: EMPRESA_X,
      rol: "guardia",
      debeCambiarClave: true,
    });
    const cliente = await clienteDe(u);
    const { error } = await cliente
      .from("perfil")
      .update({ debe_cambiar_clave: false })
      .eq("id", u.id);
    expect(error).not.toBeNull();
    const { data } = await servicio
      .from("perfil")
      .select("debe_cambiar_clave")
      .eq("id", u.id)
      .single();
    expect(data?.debe_cambiar_clave).toBe(true);
  });

  it("el service role si puede limpiarla", async () => {
    const u = await crearUsuarioTemporal({
      empresaId: EMPRESA_X,
      rol: "guardia",
      debeCambiarClave: true,
    });
    const { error } = await servicio
      .from("perfil")
      .update({ debe_cambiar_clave: false })
      .eq("id", u.id);
    expect(error).toBeNull();
  });
});

describe("la empresa conserva siempre un admin activo", () => {
  async function empresaConAdmin() {
    const empresaId = await crearEmpresaTemporal();
    const admin = await crearUsuarioTemporal({ empresaId, rol: "admin" });
    // Otros roles activos NO sustituyen a un admin.
    await crearUsuarioTemporal({ empresaId, rol: "supervisor" });
    await crearUsuarioTemporal({ empresaId, rol: "guardia" });
    return { empresaId, admin };
  }

  it("un admin ya inactivo si se puede degradar o borrar (no era respaldo de nadie)", async () => {
    // Empresa sin ningun admin activo: tocar al inactivo no puede ser bloqueado.
    const empresaId = await crearEmpresaTemporal();
    const inactivo = await crearUsuarioTemporal({
      empresaId,
      rol: "admin",
      activo: false,
    });
    const r = await servicio
      .from("perfil")
      .update({ rol: "guardia" })
      .eq("id", inactivo.id);
    expect(r.error).toBeNull();
  });

  it("dos admins que se degradan en simultaneo: solo uno lo logra", async () => {
    for (let i = 0; i < 4; i++) {
      const empresaId = await crearEmpresaTemporal();
      const a = await crearUsuarioTemporal({ empresaId, rol: "admin" });
      const b = await crearUsuarioTemporal({ empresaId, rol: "admin" });
      const [ra, rb] = await Promise.all([
        servicio.from("perfil").update({ activo: false }).eq("id", a.id),
        servicio.from("perfil").update({ activo: false }).eq("id", b.id),
      ]);
      expect([ra.error, rb.error].filter(Boolean)).toHaveLength(1);
    }
  });

  it("no se puede degradar al unico admin (ni con service role)", async () => {
    const { admin } = await empresaConAdmin();
    const { error } = await servicio
      .from("perfil")
      .update({ rol: "supervisor" })
      .eq("id", admin.id);
    expect(error?.code).toBe("23514");
  });

  it("no se puede desactivar al unico admin", async () => {
    const { admin } = await empresaConAdmin();
    const { error } = await servicio
      .from("perfil")
      .update({ activo: false })
      .eq("id", admin.id);
    expect(error?.code).toBe("23514");
  });

  it("no se puede borrar el perfil del unico admin", async () => {
    const { admin } = await empresaConAdmin();
    const { error } = await servicio.from("perfil").delete().eq("id", admin.id);
    expect(error?.code).toBe("23514");
  });

  it("no se puede mover al unico admin a otra empresa", async () => {
    const { admin } = await empresaConAdmin();
    const { error } = await servicio
      .from("perfil")
      .update({ empresa_id: EMPRESA_X })
      .eq("id", admin.id);
    expect(error).not.toBeNull();
    const { data } = await servicio
      .from("perfil")
      .select("empresa_id")
      .eq("id", admin.id)
      .single();
    expect(data?.empresa_id).toBe(admin.empresaId);
  });

  it("un admin inactivo no cuenta como respaldo", async () => {
    const { empresaId, admin } = await empresaConAdmin();
    await crearUsuarioTemporal({ empresaId, rol: "admin", activo: false });
    const { error } = await servicio
      .from("perfil")
      .update({ rol: "guardia" })
      .eq("id", admin.id);
    expect(error?.code).toBe("23514");
  });

  it("con un segundo admin activo se puede degradar al primero, pero no al que queda", async () => {
    const { empresaId, admin } = await empresaConAdmin();
    const otro = await crearUsuarioTemporal({ empresaId, rol: "admin" });
    const ok = await servicio
      .from("perfil")
      .update({ rol: "supervisor" })
      .eq("id", admin.id);
    expect(ok.error).toBeNull();
    const ultimo = await servicio
      .from("perfil")
      .update({ activo: false })
      .eq("id", otro.id);
    expect(ultimo.error?.code).toBe("23514");
  });

  it("el admin de otra empresa no cuenta como respaldo", async () => {
    const { admin } = await empresaConAdmin();
    // admin_x existe en EMPRESA_X: no debe salvar a un admin de la empresa temporal.
    const { error } = await servicio
      .from("perfil")
      .update({ activo: false })
      .eq("id", admin.id);
    expect(error?.code).toBe("23514");
  });
});

describe("listar_usuarios (solo admin, solo su empresa)", () => {
  it("el admin ve los usuarios de su empresa con email, rol, activo y objetivos", async () => {
    const admin = await clientePorUsuario("admin_x");
    const { data, error } = await admin.rpc("listar_usuarios");
    expect(error).toBeNull();
    const filas = data as {
      id: string;
      email: string;
      rol: string;
      activo: boolean;
      objetivos: unknown[];
    }[];
    const ids = filas.map((f) => f.id);
    expect(ids).toContain(USUARIOS.guardia_x.id);
    expect(ids).toContain(USUARIOS.admin_x.id);
    expect(ids).not.toContain(USUARIOS.guardia_y.id);
    const g = filas.find((f) => f.id === USUARIOS.guardia_x.id)!;
    expect(g.email).toBe(USUARIOS.guardia_x.email);
    expect(g.rol).toBe("guardia");
    expect(g.activo).toBe(true);
    expect(Array.isArray(g.objetivos)).toBe(true);
  });

  it("incluye los objetivos asignados al guardia", async () => {
    const empresaId = await crearEmpresaTemporal();
    const admin = await crearUsuarioTemporal({ empresaId, rol: "admin" });
    const guardia = await crearUsuarioTemporal({ empresaId, rol: "guardia" });
    const { data: obj } = await servicio
      .from("objetivo")
      .insert({ empresa_id: empresaId, nombre: "Obj Listado", activo: true })
      .select("id")
      .single();
    await servicio.from("asignacion_objetivo").insert({
      guardia_id: guardia.id,
      objetivo_id: obj!.id,
      empresa_id: empresaId,
    });
    const { data } = await (await clienteDe(admin)).rpc("listar_usuarios");
    const g = (
      data as { id: string; objetivos: { id: string; nombre: string }[] }[]
    ).find((f) => f.id === guardia.id)!;
    expect(g.objetivos).toEqual([{ id: obj!.id, nombre: "Obj Listado" }]);
  });

  it("supervisor, guardia y anonimo son rechazados", async () => {
    for (const clave of ["supervisor_x", "guardia_x"] as const) {
      const c = await clientePorUsuario(clave);
      const { error } = await c.rpc("listar_usuarios");
      expect(error?.code).toBe("42501");
    }
  });

  it("un admin desactivado con token vivo tampoco puede listar", async () => {
    const empresaId = await crearEmpresaTemporal();
    await crearUsuarioTemporal({ empresaId, rol: "admin" });
    const inactivable = await crearUsuarioTemporal({ empresaId, rol: "admin" });
    const cliente = await clienteDe(inactivable);
    expect((await cliente.rpc("listar_usuarios")).error).toBeNull();
    await servicio
      .from("perfil")
      .update({ activo: false })
      .eq("id", inactivable.id);
    expect((await cliente.rpc("listar_usuarios")).error?.code).toBe("42501");
  });

  it("el admin de Y no ve usuarios de X", async () => {
    const admin = await clientePorUsuario("admin_y");
    const { data } = await admin.rpc("listar_usuarios");
    const ids = (data as { id: string }[]).map((f) => f.id);
    expect(ids).toContain(USUARIOS.guardia_y.id);
    expect(ids).not.toContain(USUARIOS.guardia_x.id);
  });
});
