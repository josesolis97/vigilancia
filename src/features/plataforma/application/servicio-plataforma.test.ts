import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { crearEmpresa, exigirOperador } from "./servicio-plataforma";

type Opciones = {
  claims?: Record<string, unknown> | null;
  esOperador?: boolean;
  errorUsuario?: { code?: string; message: string } | null;
  errorPerfil?: { message: string } | null;
};

/** Fakes minimos de los dos clientes: registran inserts y borrados. */
function contexto(op: Opciones = {}) {
  const registro = {
    inserts: [] as { tabla: string; fila: unknown }[],
    borrados: [] as string[],
    usuariosBorrados: [] as string[],
  };
  const sesion = {
    auth: {
      getClaims: async () => ({
        data: {
          claims:
            op.claims === undefined
              ? { sub: "op-1", plataforma: true }
              : op.claims,
        },
      }),
    },
  };
  const servicio = {
    from: (tabla: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: op.esOperador === false ? null : { usuario_id: "op-1" },
            error: null,
          }),
        }),
      }),
      insert: (fila: unknown) => {
        registro.inserts.push({ tabla, fila });
        if (tabla === "empresa") {
          return {
            select: () => ({
              single: async () => ({ data: { id: "emp-nueva" }, error: null }),
            }),
          };
        }
        return Promise.resolve({ error: op.errorPerfil ?? null });
      },
      delete: () => ({
        eq: async (_c: string, id: string) => {
          registro.borrados.push(`${tabla}:${id}`);
          return { error: null };
        },
      }),
    }),
    auth: {
      admin: {
        createUser: vi.fn(async () =>
          op.errorUsuario
            ? { data: { user: null }, error: op.errorUsuario }
            : { data: { user: { id: "admin-nuevo" } }, error: null },
        ),
        deleteUser: async (id: string) => {
          registro.usuariosBorrados.push(id);
          return { error: null };
        },
      },
    },
  };
  return {
    ctx: {
      sesion: sesion as unknown as SupabaseClient,
      servicio: servicio as unknown as SupabaseClient,
      aleatorio: (n: number) => new Uint8Array(n).fill(7),
    },
    registro,
    servicio,
  };
}

const DATOS = {
  nombre: "Seguridad Norte",
  adminNombre: "Ana Pérez",
  adminEmail: "ana@norte.com",
};

describe("exigirOperador", () => {
  it("sin el claim plataforma rechaza sin consultar la base", async () => {
    const { ctx } = contexto({ claims: { sub: "x", rol: "admin" } });
    expect((await exigirOperador(ctx)).ok).toBe(false);
  });

  it("con el claim pero sin fila en operador_plataforma rechaza", async () => {
    const { ctx } = contexto({ esOperador: false });
    expect((await exigirOperador(ctx)).ok).toBe(false);
  });

  it("operador vigente", async () => {
    const { ctx } = contexto();
    expect(await exigirOperador(ctx)).toEqual({ ok: true, operadorId: "op-1" });
  });
});

describe("crearEmpresa", () => {
  it("crea empresa, usuario y perfil admin con clave temporal", async () => {
    const { ctx, registro } = contexto();
    const r = await crearEmpresa(ctx, DATOS);
    expect(r).toMatchObject({
      ok: true,
      empresaId: "emp-nueva",
      email: "ana@norte.com",
    });
    expect(registro.inserts).toEqual([
      { tabla: "empresa", fila: { nombre: "Seguridad Norte" } },
      {
        tabla: "perfil",
        fila: {
          id: "admin-nuevo",
          empresa_id: "emp-nueva",
          rol: "admin",
          nombre: "Ana Pérez",
          debe_cambiar_clave: true,
        },
      },
    ]);
  });

  it("un no operador no crea nada", async () => {
    const { ctx, registro } = contexto({ esOperador: false });
    expect((await crearEmpresa(ctx, DATOS)).ok).toBe(false);
    expect(registro.inserts).toEqual([]);
  });

  it("datos invalidos: errores por campo y nada creado", async () => {
    const { ctx, registro } = contexto();
    const r = await crearEmpresa(ctx, { ...DATOS, adminEmail: "x" });
    expect(r).toMatchObject({ ok: false, errores: { adminEmail: /email/ } });
    expect(registro.inserts).toEqual([]);
  });

  it("email ya usado: borra la empresa recien creada", async () => {
    const { ctx, registro } = contexto({
      errorUsuario: { code: "email_exists", message: "already registered" },
    });
    const r = await crearEmpresa(ctx, DATOS);
    expect(r).toMatchObject({ ok: false, errores: { adminEmail: /existe/ } });
    expect(registro.borrados).toEqual(["empresa:emp-nueva"]);
  });

  it("si falla el perfil deshace usuario y empresa", async () => {
    const { ctx, registro } = contexto({ errorPerfil: { message: "x" } });
    expect((await crearEmpresa(ctx, DATOS)).ok).toBe(false);
    expect(registro.usuariosBorrados).toEqual(["admin-nuevo"]);
    expect(registro.borrados).toEqual(["empresa:emp-nueva"]);
  });
});
