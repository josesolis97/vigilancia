import { randomUUID } from "node:crypto";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { evaluarClave } from "@/features/usuarios/domain/clave";
import {
  cambiarEstadoUsuario,
  crearUsuario,
  editarUsuario,
  restablecerClaveUsuario,
} from "@/features/usuarios/application/servicio-usuarios";

import {
  API_ANON_KEY,
  API_URL,
  clientePorUsuario,
  clienteServicio,
  EMPRESA_X,
  EMPRESA_Y,
  sqlConsulta,
  USUARIOS,
  type ClaveUsuario,
} from "./helpers";
import {
  clienteDe,
  crearEmpresaTemporal,
  crearUsuarioTemporal,
  purgarTemporales,
  registrarUsuario,
} from "./usuarios-helpers";

// Slice 13a: acciones de usuarios (admin). Se prueban las funciones de aplicacion con una
// sesion real (getClaims) y el cliente service_role real, igual que las server actions.

const servicio = clienteServicio();
const OBJ_X1 = "bbbbbbbb-0000-0000-0000-0000000013a1";
const OBJ_X2 = "bbbbbbbb-0000-0000-0000-0000000013a2";
const OBJ_Y1 = "bbbbbbbb-0000-0000-0000-0000000013a3";

async function ctx(clave: ClaveUsuario) {
  return { sesion: await clientePorUsuario(clave), servicio };
}

const emailNuevo = () => `nuevo.${randomUUID()}@test.local`;

async function crearGuardiaComoAdmin(extra: { objetivos?: string[] } = {}) {
  const r = await crearUsuario(await ctx("admin_x"), {
    email: emailNuevo(),
    nombre: "Guardia Nuevo",
    rol: "guardia",
    objetivos: extra.objetivos ?? [],
  });
  if (!r.ok) throw new Error(r.mensaje);
  registrarUsuario(r.id);
  return r;
}

type Fallas = { insertEn?: string; actualizarAuth?: boolean };
const FALLA = { message: "falla simulada", code: "XX000" };

/** service_role que falla a pedido (para probar la compensacion de pasos parciales). */
function servicioConFallas(fallas: Fallas): SupabaseClient {
  const atar = (obj: object, prop: string | symbol) => {
    const v = Reflect.get(obj, prop) as unknown;
    return typeof v === "function" ? v.bind(obj) : v;
  };
  return new Proxy(servicio, {
    get(t, prop) {
      if (prop === "from") {
        return (tabla: string) => {
          const q = t.from(tabla);
          if (tabla !== fallas.insertEn) return q;
          return new Proxy(q, {
            get(qt, p) {
              if (p === "insert") {
                return () => Promise.resolve({ data: null, error: FALLA });
              }
              return atar(qt, p);
            },
          });
        };
      }
      if (prop === "auth" && fallas.actualizarAuth) {
        return {
          admin: new Proxy(t.auth.admin, {
            get(at, p) {
              if (p === "updateUserById") {
                return async () => ({ data: null, error: FALLA });
              }
              return atar(at, p);
            },
          }),
        };
      }
      return atar(t, prop);
    },
  }) as SupabaseClient;
}

async function existeUsuarioAuth(email: string) {
  const { data } = await servicio.auth.admin.listUsers({ perPage: 1000 });
  return data.users.some((u) => u.email === email);
}

/** Quien llama y victima descartables: un bypass de autorizacion no debe tocar usuarios sembrados. */
async function ctxTemporal(rol: "supervisor" | "guardia") {
  const u = await crearUsuarioTemporal({ empresaId: EMPRESA_X, rol });
  return { sesion: await clienteDe(u), servicio };
}

function victimaEnX() {
  return crearUsuarioTemporal({ empresaId: EMPRESA_X, rol: "guardia" });
}

async function perfilDe(id: string) {
  const { data } = await servicio
    .from("perfil")
    .select("empresa_id, rol, nombre, activo, debe_cambiar_clave")
    .eq("id", id)
    .maybeSingle();
  return data;
}

async function objetivosDe(id: string): Promise<string[]> {
  const { data } = await servicio
    .from("asignacion_objetivo")
    .select("objetivo_id")
    .eq("guardia_id", id);
  return (data ?? []).map((r) => r.objetivo_id as string).sort();
}

async function puedeIngresar(email: string, password: string) {
  const c = createClient(API_URL, API_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await c.auth.signInWithPassword({ email, password });
  return error === null;
}

beforeAll(async () => {
  const filas = [
    { id: OBJ_X1, empresa_id: EMPRESA_X, nombre: "Obj 13a Uno", activo: true },
    { id: OBJ_X2, empresa_id: EMPRESA_X, nombre: "Obj 13a Dos", activo: true },
    { id: OBJ_Y1, empresa_id: EMPRESA_Y, nombre: "Obj 13a Y", activo: true },
  ];
  const { error } = await servicio.from("objetivo").upsert(filas);
  expect(error).toBeNull();
});

afterAll(async () => {
  purgarTemporales();
  await servicio
    .from("asignacion_objetivo")
    .delete()
    .in("objetivo_id", [OBJ_X1, OBJ_X2, OBJ_Y1]);
  await servicio.from("objetivo").delete().in("id", [OBJ_X1, OBJ_X2, OBJ_Y1]);
});

describe("autorizacion: solo un admin activo opera", () => {
  const entrada = () => ({
    email: emailNuevo(),
    nombre: "Intruso",
    rol: "guardia" as const,
    objetivos: [],
  });

  it.each(["supervisor", "guardia"] as const)(
    "un %s no puede crear usuarios",
    async (rol) => {
      const e = entrada();
      const r = await crearUsuario(await ctxTemporal(rol), e);
      expect(r.ok).toBe(false);
      const { data } = await servicio.auth.admin.listUsers({ perPage: 1000 });
      expect(data.users.some((u) => u.email === e.email)).toBe(false);
    },
  );

  it.each(["supervisor", "guardia"] as const)(
    "un %s no puede editar, desactivar ni restablecer",
    async (rol) => {
      const c = await ctxTemporal(rol);
      const objetivo = (await victimaEnX()).id;
      expect(
        (
          await editarUsuario(c, objetivo, {
            nombre: "Hack",
            rol: "admin",
            objetivos: [],
          })
        ).ok,
      ).toBe(false);
      expect((await cambiarEstadoUsuario(c, objetivo, false)).ok).toBe(false);
      expect((await restablecerClaveUsuario(c, objetivo)).ok).toBe(false);
      const p = await perfilDe(objetivo);
      expect(p).toMatchObject({
        rol: "guardia",
        activo: true,
        debe_cambiar_clave: false,
      });
      expect(p?.nombre).not.toBe("Hack");
    },
  );

  it("sin sesion es rechazado", async () => {
    const anonimo = createClient(API_URL, API_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const r = await crearUsuario({ sesion: anonimo, servicio }, entrada());
    expect(r.ok).toBe(false);
  });

  it("un admin desactivado con JWT vigente es rechazado (service_role no mira RLS)", async () => {
    const empresaId = await crearEmpresaTemporal();
    await crearUsuarioTemporal({ empresaId, rol: "admin" });
    const a = await crearUsuarioTemporal({ empresaId, rol: "admin" });
    const sesion = await clienteDe(a);
    await servicio.from("perfil").update({ activo: false }).eq("id", a.id);
    const r = await crearUsuario({ sesion, servicio }, entrada());
    expect(r.ok).toBe(false);
  });

  it("un admin degradado con JWT vigente es rechazado", async () => {
    const empresaId = await crearEmpresaTemporal();
    await crearUsuarioTemporal({ empresaId, rol: "admin" });
    const a = await crearUsuarioTemporal({ empresaId, rol: "admin" });
    const sesion = await clienteDe(a);
    await servicio.from("perfil").update({ rol: "supervisor" }).eq("id", a.id);
    const r = await crearUsuario({ sesion, servicio }, entrada());
    expect(r.ok).toBe(false);
  });

  it("un admin movido a otra empresa con un JWT vigente es rechazado", async () => {
    const empresaA = await crearEmpresaTemporal();
    const empresaB = await crearEmpresaTemporal();
    await crearUsuarioTemporal({ empresaId: empresaA, rol: "admin" });
    const a = await crearUsuarioTemporal({ empresaId: empresaA, rol: "admin" });
    const sesion = await clienteDe(a);
    await servicio
      .from("perfil")
      .update({ empresa_id: empresaB })
      .eq("id", a.id);
    const r = await crearUsuario({ sesion, servicio }, entrada());
    expect(r.ok).toBe(false);
  });

  it("un admin con clave por cambiar no puede operar", async () => {
    const empresaId = await crearEmpresaTemporal();
    const a = await crearUsuarioTemporal({
      empresaId,
      rol: "admin",
      debeCambiarClave: true,
    });
    const r = await crearUsuario(
      { sesion: await clienteDe(a), servicio },
      entrada(),
    );
    expect(r.ok).toBe(false);
  });
});

describe("crearUsuario", () => {
  it("crea un guardia con clave temporal fuerte, marcado para cambiarla y con sus objetivos", async () => {
    const email = emailNuevo();
    const r = await crearUsuario(await ctx("admin_x"), {
      email: ` ${email.toUpperCase()} `,
      nombre: "  Ana Nueva ",
      rol: "guardia",
      objetivos: [OBJ_X1, OBJ_X2],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    registrarUsuario(r.id);
    expect(r.email).toBe(email);
    expect(evaluarClave(r.claveTemporal).ok).toBe(true);
    expect(r.claveTemporal).toHaveLength(16);

    expect(await perfilDe(r.id)).toMatchObject({
      empresa_id: EMPRESA_X,
      rol: "guardia",
      nombre: "Ana Nueva",
      activo: true,
      debe_cambiar_clave: true,
    });
    expect(await objetivosDe(r.id)).toEqual([OBJ_X1, OBJ_X2].sort());

    // La clave solo existe como hash en GoTrue.
    const hash = sqlConsulta(
      `select encrypted_password from auth.users where id = '${r.id}'`,
    );
    expect(hash).not.toContain(r.claveTemporal);
    expect(hash.startsWith("$2")).toBe(true);

    // Puede ingresar con la clave temporal y su token declara el cambio pendiente.
    const cliente = await clienteDe({ email, password: r.claveTemporal });
    const { data } = await cliente.auth.getClaims();
    expect(data?.claims.rol).toBe("guardia");
    expect(data?.claims.empresa_id).toBe(EMPRESA_X);
    expect(data?.claims.debe_cambiar_clave).toBe(true);
  });

  it("la empresa sale de las claims del admin (admin de Y crea en Y)", async () => {
    const r = await crearUsuario(await ctx("admin_y"), {
      email: emailNuevo(),
      nombre: "Guardia De Y",
      rol: "supervisor",
      objetivos: [],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    registrarUsuario(r.id);
    expect((await perfilDe(r.id))?.empresa_id).toBe(EMPRESA_Y);
  });

  it("supervisor y admin se crean sin objetivos aunque se manden", async () => {
    const r = await crearUsuario(await ctx("admin_x"), {
      email: emailNuevo(),
      nombre: "Otro Admin",
      rol: "admin",
      objetivos: [OBJ_X1],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    registrarUsuario(r.id);
    expect(await objetivosDe(r.id)).toEqual([]);
    expect((await perfilDe(r.id))?.rol).toBe("admin");
  });

  it("rechaza un email ya registrado (de cualquier empresa)", async () => {
    const r = await crearUsuario(await ctx("admin_x"), {
      email: USUARIOS.guardia_y.email,
      nombre: "Duplicado",
      rol: "guardia",
      objetivos: [],
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores?.email).toBeDefined();
  });

  it("rechaza entradas invalidas sin crear nada", async () => {
    const r = await crearUsuario(await ctx("admin_x"), {
      email: "no-es-email",
      nombre: "",
      rol: "root",
      objetivos: [],
    });
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(Object.keys(r.errores ?? {}).sort()).toEqual([
        "email",
        "nombre",
        "rol",
      ]);
  });

  it("rechaza objetivos de otra empresa y no deja el usuario creado", async () => {
    const e = emailNuevo();
    const r = await crearUsuario(await ctx("admin_x"), {
      email: e,
      nombre: "Con Objetivo Ajeno",
      rol: "guardia",
      objetivos: [OBJ_X1, OBJ_Y1],
    });
    expect(r.ok).toBe(false);
    const { data } = await servicio.auth.admin.listUsers({ perPage: 1000 });
    expect(data.users.some((u) => u.email === e)).toBe(false);
  });

  it("rechaza objetivos inexistentes", async () => {
    const r = await crearUsuario(await ctx("admin_x"), {
      email: emailNuevo(),
      nombre: "Con Objetivo Fantasma",
      rol: "guardia",
      objetivos: [randomUUID()],
    });
    expect(r.ok).toBe(false);
  });
});

describe("pasos parciales: se compensan si algo falla", () => {
  it("crear: si falla el perfil no queda el usuario de GoTrue", async () => {
    const email = emailNuevo();
    const sesion = await clientePorUsuario("admin_x");
    const r = await crearUsuario(
      { sesion, servicio: servicioConFallas({ insertEn: "perfil" }) },
      { email, nombre: "Sin Perfil", rol: "guardia", objetivos: [] },
    );
    expect(r.ok).toBe(false);
    expect(await existeUsuarioAuth(email)).toBe(false);
  });

  it("crear: si fallan las asignaciones no queda ni perfil ni usuario", async () => {
    const email = emailNuevo();
    const nombreUnico = `Sin Asignar ${randomUUID()}`;
    const sesion = await clientePorUsuario("admin_x");
    const r = await crearUsuario(
      {
        sesion,
        servicio: servicioConFallas({ insertEn: "asignacion_objetivo" }),
      },
      { email, nombre: nombreUnico, rol: "guardia", objetivos: [OBJ_X1] },
    );
    expect(r.ok).toBe(false);
    expect(await existeUsuarioAuth(email)).toBe(false);
    const { count } = await servicio
      .from("perfil")
      .select("id", { count: "exact", head: true })
      .eq("nombre", nombreUnico);
    expect(count).toBe(0);
  });

  it("desactivar: si falla el ban en GoTrue el perfil vuelve a activo", async () => {
    const g = await crearGuardiaComoAdmin();
    const sesion = await clientePorUsuario("admin_x");
    const r = await cambiarEstadoUsuario(
      { sesion, servicio: servicioConFallas({ actualizarAuth: true }) },
      g.id,
      false,
    );
    expect(r.ok).toBe(false);
    expect((await perfilDe(g.id))?.activo).toBe(true);
  });

  it("reactivar: si falla el desbaneo el perfil vuelve a inactivo", async () => {
    const g = await crearGuardiaComoAdmin();
    await cambiarEstadoUsuario(await ctx("admin_x"), g.id, false);
    const sesion = await clientePorUsuario("admin_x");
    const r = await cambiarEstadoUsuario(
      { sesion, servicio: servicioConFallas({ actualizarAuth: true }) },
      g.id,
      true,
    );
    expect(r.ok).toBe(false);
    expect((await perfilDe(g.id))?.activo).toBe(false);
  });
});

describe("editarUsuario", () => {
  it("cambia nombre, rol y reemplaza las asignaciones (diff)", async () => {
    const g = await crearGuardiaComoAdmin({ objetivos: [OBJ_X1] });
    const admin = await ctx("admin_x");
    const r = await editarUsuario(admin, g.id, {
      nombre: " Nombre Editado ",
      rol: "guardia",
      objetivos: [OBJ_X2],
    });
    expect(r.ok).toBe(true);
    expect(await perfilDe(g.id)).toMatchObject({
      nombre: "Nombre Editado",
      rol: "guardia",
    });
    expect(await objetivosDe(g.id)).toEqual([OBJ_X2]);
  });

  it("al pasar a supervisor se quitan las asignaciones", async () => {
    const g = await crearGuardiaComoAdmin({ objetivos: [OBJ_X1, OBJ_X2] });
    const r = await editarUsuario(await ctx("admin_x"), g.id, {
      nombre: "Ahora Supervisor",
      rol: "supervisor",
      objetivos: [OBJ_X1],
    });
    expect(r.ok).toBe(true);
    expect((await perfilDe(g.id))?.rol).toBe("supervisor");
    expect(await objetivosDe(g.id)).toEqual([]);
  });

  it("no se asignan objetivos de otra empresa", async () => {
    const g = await crearGuardiaComoAdmin({ objetivos: [OBJ_X1] });
    const r = await editarUsuario(await ctx("admin_x"), g.id, {
      nombre: "Guardia",
      rol: "guardia",
      objetivos: [OBJ_Y1],
    });
    expect(r.ok).toBe(false);
    expect(await objetivosDe(g.id)).toEqual([OBJ_X1]);
  });

  it("un admin de Y no puede tocar usuarios de X", async () => {
    const admin = await ctx("admin_y");
    const objetivo = (await victimaEnX()).id;
    const antes = await perfilDe(objetivo);
    const r = await editarUsuario(admin, objetivo, {
      nombre: "Secuestrado",
      rol: "admin",
      objetivos: [],
    });
    expect(r.ok).toBe(false);
    expect(await perfilDe(objetivo)).toEqual(antes);
  });

  it("no cambia la empresa: sigue en la del usuario", async () => {
    const g = await crearGuardiaComoAdmin();
    await editarUsuario(await ctx("admin_x"), g.id, {
      nombre: "Sigue En X",
      rol: "guardia",
      objetivos: [],
      empresa_id: EMPRESA_Y,
    } as never);
    expect((await perfilDe(g.id))?.empresa_id).toBe(EMPRESA_X);
  });

  it("un admin no puede degradarse a si mismo (aunque haya otro admin)", async () => {
    const empresaId = await crearEmpresaTemporal();
    const a = await crearUsuarioTemporal({ empresaId, rol: "admin" });
    await crearUsuarioTemporal({ empresaId, rol: "admin" });
    const r = await editarUsuario(
      { sesion: await clienteDe(a), servicio },
      a.id,
      {
        nombre: "Admin Uno",
        rol: "supervisor",
        objetivos: [],
      },
    );
    expect(r.ok).toBe(false);
    expect((await perfilDe(a.id))?.rol).toBe("admin");
  });

  it("un admin si puede editar su propio nombre manteniendo el rol", async () => {
    const empresaId = await crearEmpresaTemporal();
    const a = await crearUsuarioTemporal({ empresaId, rol: "admin" });
    const r = await editarUsuario(
      { sesion: await clienteDe(a), servicio },
      a.id,
      {
        nombre: "Admin Renombrado",
        rol: "admin",
        objetivos: [],
      },
    );
    expect(r.ok).toBe(true);
    expect((await perfilDe(a.id))?.nombre).toBe("Admin Renombrado");
  });

  it("un admin puede degradar a otro admin si queda al menos uno activo", async () => {
    const empresaId = await crearEmpresaTemporal();
    const a = await crearUsuarioTemporal({ empresaId, rol: "admin" });
    const b = await crearUsuarioTemporal({ empresaId, rol: "admin" });
    const r = await editarUsuario(
      { sesion: await clienteDe(a), servicio },
      b.id,
      {
        nombre: "Ya No Admin",
        rol: "supervisor",
        objetivos: [],
      },
    );
    expect(r.ok).toBe(true);
    expect((await perfilDe(b.id))?.rol).toBe("supervisor");
  });

  it("usuario inexistente: no encontrado", async () => {
    const r = await editarUsuario(await ctx("admin_x"), randomUUID(), {
      nombre: "Nadie",
      rol: "guardia",
      objetivos: [],
    });
    expect(r.ok).toBe(false);
  });

  it("dos admins que se degradan entre si en simultaneo: la empresa conserva uno", async () => {
    const empresaId = await crearEmpresaTemporal();
    const a = await crearUsuarioTemporal({ empresaId, rol: "admin" });
    const b = await crearUsuarioTemporal({ empresaId, rol: "admin" });
    const [ca, cb] = [
      { sesion: await clienteDe(a), servicio },
      { sesion: await clienteDe(b), servicio },
    ];
    const [r1, r2] = await Promise.all([
      editarUsuario(ca, b.id, {
        nombre: "Admin B",
        rol: "guardia",
        objetivos: [],
      }),
      editarUsuario(cb, a.id, {
        nombre: "Admin A",
        rol: "guardia",
        objetivos: [],
      }),
    ]);
    expect([r1.ok, r2.ok].filter(Boolean)).toHaveLength(1);
    const perdedor = r1.ok ? r2 : r1;
    expect(!perdedor.ok && perdedor.mensaje).toMatch(
      /al menos un administrador/,
    );
    const { count } = await servicio
      .from("perfil")
      .select("id", { count: "exact", head: true })
      .eq("empresa_id", empresaId)
      .eq("rol", "admin");
    expect(count).toBe(1);
  });
});

describe("cambiarEstadoUsuario (desactivar / reactivar)", () => {
  it("desactivar: no puede ingresar ni renovar la sesion y pierde el rol", async () => {
    const g = await crearGuardiaComoAdmin();
    // Cambia la clave "como el usuario" para poder loguearlo con una conocida.
    await servicio.auth.admin.updateUserById(g.id, { password: "password123" });
    const sesionViva = await clienteDe({
      email: g.email,
      password: "password123",
    });

    const r = await cambiarEstadoUsuario(await ctx("admin_x"), g.id, false);
    expect(r.ok).toBe(true);
    expect((await perfilDe(g.id))?.activo).toBe(false);

    expect(await puedeIngresar(g.email, "password123")).toBe(false);
    const renovada = await sesionViva.auth.refreshSession();
    expect(renovada.error).not.toBeNull();
    const { data } = await sesionViva.from("perfil").select("id");
    expect(data).toEqual([]);
  });

  it("reactivar: vuelve a poder ingresar con el rol", async () => {
    const g = await crearGuardiaComoAdmin();
    await servicio.auth.admin.updateUserById(g.id, { password: "password123" });
    const admin = await ctx("admin_x");
    await cambiarEstadoUsuario(admin, g.id, false);
    expect(await puedeIngresar(g.email, "password123")).toBe(false);

    const r = await cambiarEstadoUsuario(admin, g.id, true);
    expect(r.ok).toBe(true);
    expect((await perfilDe(g.id))?.activo).toBe(true);
    const cliente = await clienteDe({
      email: g.email,
      password: "password123",
    });
    const { data } = await cliente.auth.getClaims();
    expect(data?.claims.rol).toBe("guardia");
  });

  it("un admin no puede desactivarse a si mismo (aunque haya otro admin)", async () => {
    const empresaId = await crearEmpresaTemporal();
    const a = await crearUsuarioTemporal({ empresaId, rol: "admin" });
    await crearUsuarioTemporal({ empresaId, rol: "admin" });
    const r = await cambiarEstadoUsuario(
      { sesion: await clienteDe(a), servicio },
      a.id,
      false,
    );
    expect(r.ok).toBe(false);
    expect((await perfilDe(a.id))?.activo).toBe(true);
    expect(await puedeIngresar(a.email, a.password)).toBe(true);
  });

  it("un admin de Y no puede desactivar a un usuario de X", async () => {
    const v = await victimaEnX();
    const r = await cambiarEstadoUsuario(await ctx("admin_y"), v.id, false);
    expect(r.ok).toBe(false);
    expect((await perfilDe(v.id))?.activo).toBe(true);
    expect(await puedeIngresar(v.email, v.password)).toBe(true);
  });

  it("usuario inexistente: no encontrado", async () => {
    const r = await cambiarEstadoUsuario(
      await ctx("admin_x"),
      randomUUID(),
      false,
    );
    expect(r.ok).toBe(false);
  });

  it("dos admins que se desactivan entre si en simultaneo: queda uno activo", async () => {
    const empresaId = await crearEmpresaTemporal();
    const a = await crearUsuarioTemporal({ empresaId, rol: "admin" });
    const b = await crearUsuarioTemporal({ empresaId, rol: "admin" });
    const [ca, cb] = [
      { sesion: await clienteDe(a), servicio },
      { sesion: await clienteDe(b), servicio },
    ];
    const [r1, r2] = await Promise.all([
      cambiarEstadoUsuario(ca, b.id, false),
      cambiarEstadoUsuario(cb, a.id, false),
    ]);
    expect([r1.ok, r2.ok].filter(Boolean)).toHaveLength(1);
    // El que perdio la carrera fue baneado solo si su perfil quedo inactivo: el activo ingresa.
    const { count } = await servicio
      .from("perfil")
      .select("id", { count: "exact", head: true })
      .eq("empresa_id", empresaId)
      .eq("activo", true);
    expect(count).toBe(1);
    const ganador = r1.ok ? b : a; // el desactivado
    const sobreviviente = r1.ok ? a : b;
    expect(await puedeIngresar(ganador.email, ganador.password)).toBe(false);
    expect(
      await puedeIngresar(sobreviviente.email, sobreviviente.password),
    ).toBe(true);
  });
});

describe("restablecerClaveUsuario", () => {
  it("genera una clave nueva, invalida la anterior y obliga a cambiarla", async () => {
    const g = await crearGuardiaComoAdmin();
    const r = await restablecerClaveUsuario(await ctx("admin_x"), g.id);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(evaluarClave(r.claveTemporal).ok).toBe(true);
    expect(r.claveTemporal).not.toBe(g.claveTemporal);
    expect(await puedeIngresar(g.email, g.claveTemporal)).toBe(false);
    expect(await puedeIngresar(g.email, r.claveTemporal)).toBe(true);
    expect((await perfilDe(g.id))?.debe_cambiar_clave).toBe(true);
  });

  it("vuelve a marcar a quien ya la habia cambiado", async () => {
    const g = await crearGuardiaComoAdmin();
    await servicio
      .from("perfil")
      .update({ debe_cambiar_clave: false })
      .eq("id", g.id);
    await restablecerClaveUsuario(await ctx("admin_x"), g.id);
    expect((await perfilDe(g.id))?.debe_cambiar_clave).toBe(true);
  });

  it("un admin de Y no puede restablecer a un usuario de X", async () => {
    const v = await victimaEnX();
    const r = await restablecerClaveUsuario(await ctx("admin_y"), v.id);
    expect(r.ok).toBe(false);
    expect(await puedeIngresar(v.email, v.password)).toBe(true);
    expect((await perfilDe(v.id))?.debe_cambiar_clave).toBe(false);
  });

  it("un admin no restablece su propia clave por esta via", async () => {
    const empresaId = await crearEmpresaTemporal();
    const a = await crearUsuarioTemporal({ empresaId, rol: "admin" });
    const r = await restablecerClaveUsuario(
      { sesion: await clienteDe(a), servicio },
      a.id,
    );
    expect(r.ok).toBe(false);
    expect(await puedeIngresar(a.email, a.password)).toBe(true);
  });

  it("no restablece a un usuario desactivado", async () => {
    const g = await crearGuardiaComoAdmin();
    await cambiarEstadoUsuario(await ctx("admin_x"), g.id, false);
    const r = await restablecerClaveUsuario(await ctx("admin_x"), g.id);
    expect(r.ok).toBe(false);
  });

  it("usuario inexistente: no encontrado", async () => {
    const r = await restablecerClaveUsuario(await ctx("admin_x"), randomUUID());
    expect(r.ok).toBe(false);
  });
});
