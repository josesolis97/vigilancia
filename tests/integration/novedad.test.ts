import { randomUUID } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  clientePorUsuario,
  clienteServicio,
  EMPRESA_X,
  EMPRESA_Y,
  sqlAdmin,
  USUARIOS,
} from "./helpers";

// Slice 7b (7.3-7.5): novedad inmutable, RPC registrar_novedad idempotente (turno abierto,
// tipo activo, requiere_foto), correcciones con corrige_a (R5.3, R5.4), RLS por objetivo.

const OBJ = "bbbbbbbb-0000-0000-0000-0000000007a1"; // X, asignado a guardia_x
const OBJ2 = "bbbbbbbb-0000-0000-0000-0000000007a2"; // X, asignado a guardia_x
const OBJ_NOASIG = "bbbbbbbb-0000-0000-0000-0000000007a3"; // X, nadie asignado
const OBJ_Y = "bbbbbbbb-0000-0000-0000-0000000007a4"; // Y, asignado a guardia_y
const OBJETIVOS = [OBJ, OBJ2, OBJ_NOASIG, OBJ_Y];
const PUNTO = "dddddddd-0000-0000-0000-0000000007c1"; // de OBJ
const PUNTO_OTRO = "dddddddd-0000-0000-0000-0000000007c2"; // de OBJ2
const T_MEDIA = "eeeeeeee-0000-0000-0000-0000000007d1";
const T_CRITICA_FOTO = "eeeeeeee-0000-0000-0000-0000000007d2";
const T_INACTIVO = "eeeeeeee-0000-0000-0000-0000000007d3";
const T_Y = "eeeeeeee-0000-0000-0000-0000000007d4";
const T_OTRA_MEDIA = "eeeeeeee-0000-0000-0000-0000000007d5";
const PLAN_A = "cccccccc-0000-0000-0000-0000000007f1"; // plan de OBJ
const PLAN_B = "cccccccc-0000-0000-0000-0000000007f2"; // plan de OBJ2
let RONDA_A = "";
let RONDA_B = "";
const TIPOS = [T_MEDIA, T_CRITICA_FOTO, T_INACTIVO, T_Y, T_OTRA_MEDIA];

const servicio = clienteServicio();
let guardiaX: SupabaseClient;
let guardiaY: SupabaseClient;
let supervisorX: SupabaseClient;
let supervisorY: SupabaseClient;
let adminX: SupabaseClient;

const lista = (ids: string[]) => ids.map((i) => `'${i}'`).join(",");

function limpiar() {
  sqlAdmin(`
    delete from public.novedad_adjunto where novedad_id in (select id from public.novedad where objetivo_id in (${lista(OBJETIVOS)}));
    delete from public.novedad where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.fichaje where objetivo_id in (${lista(OBJETIVOS)});
  `);
}

async function ingreso(c: SupabaseClient, objetivo = OBJ) {
  const r = await c.rpc("registrar_fichaje", {
    p_id: randomUUID(),
    p_objetivo_id: objetivo,
    p_tipo: "ingreso",
    p_lat: 0,
    p_lng: 0,
    p_precision_m: 10,
    p_dispositivo_en: new Date().toISOString(),
  });
  expect(r.error).toBeNull();
}

function args(extra: Record<string, unknown> = {}) {
  return {
    p_id: randomUUID(),
    p_objetivo_id: OBJ,
    p_tipo_novedad_id: T_MEDIA,
    p_texto: "Puerta del depósito sin cerrar",
    p_adjuntos_declarados: 0,
    p_dispositivo_en: new Date().toISOString(),
    ...extra,
  };
}

const registrar = (c: SupabaseClient, a: ReturnType<typeof args>) =>
  c.rpc("registrar_novedad", a);

async function filas(objetivo = OBJ) {
  const r = await servicio
    .from("novedad")
    .select("*")
    .eq("objetivo_id", objetivo);
  return r.data ?? [];
}

/** Inserta una novedad "ajena" saltando la RPC (otro autor del mismo objetivo). */
async function sembrarNovedad(
  objetivo: string,
  extra: Record<string, unknown> = {},
) {
  const id = randomUUID();
  const r = await servicio.from("novedad").insert({
    id,
    empresa_id: objetivo === OBJ_Y ? EMPRESA_Y : EMPRESA_X,
    objetivo_id: objetivo,
    guardia_id:
      objetivo === OBJ_Y ? USUARIOS.guardia_y.id : USUARIOS.admin_x.id,
    tipo_novedad_id: objetivo === OBJ_Y ? T_Y : T_MEDIA,
    gravedad: "media",
    texto: "Sembrada",
    dispositivo_en: new Date().toISOString(),
    registrado_por: USUARIOS.admin_x.id,
    ...extra,
  });
  expect(r.error).toBeNull();
  return id;
}

beforeAll(async () => {
  limpiar();
  sqlAdmin(`
    delete from public.ronda_ejecucion where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.plan_ronda_punto where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.plan_ronda where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.punto_control where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.asignacion_objetivo where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.objetivo where id in (${lista(OBJETIVOS)});
    delete from public.tipo_novedad where id in (${lista(TIPOS)});
  `);
  await servicio.from("objetivo").insert([
    { id: OBJ, empresa_id: EMPRESA_X, nombre: "N-1" },
    { id: OBJ2, empresa_id: EMPRESA_X, nombre: "N-2" },
    { id: OBJ_NOASIG, empresa_id: EMPRESA_X, nombre: "N-3" },
    { id: OBJ_Y, empresa_id: EMPRESA_Y, nombre: "N-Y" },
  ]);
  await servicio.from("asignacion_objetivo").insert([
    {
      guardia_id: USUARIOS.guardia_x.id,
      objetivo_id: OBJ,
      empresa_id: EMPRESA_X,
    },
    {
      guardia_id: USUARIOS.guardia_x.id,
      objetivo_id: OBJ2,
      empresa_id: EMPRESA_X,
    },
    {
      guardia_id: USUARIOS.guardia_y.id,
      objetivo_id: OBJ_Y,
      empresa_id: EMPRESA_Y,
    },
  ]);
  await servicio.from("punto_control").insert([
    {
      id: PUNTO,
      empresa_id: EMPRESA_X,
      objetivo_id: OBJ,
      nombre: "N-P1",
      lat: 0,
      lng: 0,
      qr_token: "tok-s7-p1",
    },
    {
      id: PUNTO_OTRO,
      empresa_id: EMPRESA_X,
      objetivo_id: OBJ2,
      nombre: "N-P2",
      lat: 0,
      lng: 0,
      qr_token: "tok-s7-p2",
    },
  ]);
  const plan = (id: string, objetivo: string) => ({
    id,
    empresa_id: EMPRESA_X,
    objetivo_id: objetivo,
    nombre: "N-Plan",
    orden_obligatorio: false,
    frecuencia: "horarios_fijos",
    horarios: ["08:00"],
    ventana_min: 30,
    tolerancia_min: 5,
  });
  await servicio
    .from("plan_ronda")
    .insert([plan(PLAN_A, OBJ), plan(PLAN_B, OBJ2)]);
  await servicio.from("plan_ronda_punto").insert([
    {
      plan_ronda_id: PLAN_A,
      punto_control_id: PUNTO,
      objetivo_id: OBJ,
      empresa_id: EMPRESA_X,
      orden: 1,
    },
    {
      plan_ronda_id: PLAN_B,
      punto_control_id: PUNTO_OTRO,
      objetivo_id: OBJ2,
      empresa_id: EMPRESA_X,
      orden: 1,
    },
  ]);
  const inicio = new Date().toISOString();
  for (const pl of [PLAN_A, PLAN_B]) {
    const e = await servicio.rpc("insertar_ejecuciones", {
      p_plan_id: pl,
      p_inicios: [inicio],
    });
    expect(e.error).toBeNull();
  }
  const rs = await servicio
    .from("ronda_ejecucion")
    .select("id, plan_ronda_id")
    .in("plan_ronda_id", [PLAN_A, PLAN_B]);
  RONDA_A = rs.data!.find((r) => r.plan_ronda_id === PLAN_A)!.id;
  RONDA_B = rs.data!.find((r) => r.plan_ronda_id === PLAN_B)!.id;
  const t = await servicio.from("tipo_novedad").insert([
    {
      id: T_MEDIA,
      empresa_id: EMPRESA_X,
      nombre: "N-Media",
      gravedad: "media",
      requiere_foto: false,
      activo: true,
    },
    {
      id: T_CRITICA_FOTO,
      empresa_id: EMPRESA_X,
      nombre: "N-Critica",
      gravedad: "critica",
      requiere_foto: true,
      activo: true,
    },
    {
      id: T_INACTIVO,
      empresa_id: EMPRESA_X,
      nombre: "N-Inactivo",
      gravedad: "info",
      requiere_foto: false,
      activo: false,
    },
    {
      id: T_Y,
      empresa_id: EMPRESA_Y,
      nombre: "N-Y",
      gravedad: "media",
      requiere_foto: false,
      activo: true,
    },
    {
      id: T_OTRA_MEDIA,
      empresa_id: EMPRESA_X,
      nombre: "N-OtraMedia",
      gravedad: "alta",
      requiere_foto: false,
      activo: true,
    },
  ]);
  expect(t.error).toBeNull();
  [guardiaX, guardiaY, supervisorX, supervisorY, adminX] = await Promise.all([
    clientePorUsuario("guardia_x"),
    clientePorUsuario("guardia_y"),
    clientePorUsuario("supervisor_x"),
    clientePorUsuario("supervisor_y"),
    clientePorUsuario("admin_x"),
  ]);
});

beforeEach(() => limpiar());

afterAll(() => {
  limpiar();
  sqlAdmin(`
    delete from public.ronda_ejecucion where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.plan_ronda_punto where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.plan_ronda where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.punto_control where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.asignacion_objetivo where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.objetivo where id in (${lista(OBJETIVOS)});
    delete from public.tipo_novedad where id in (${lista(TIPOS)});
  `);
});

// ---------------------------------------------------------------------------
describe("registrar_novedad: caso feliz e idempotencia (R5.3, R6.4)", () => {
  it("un guardia en turno registra una novedad", async () => {
    await ingreso(guardiaX);
    const a = args({ p_lat: -34.6, p_lng: -58.38, p_precision_m: 12 });
    const r = await registrar(guardiaX, a);
    expect(r.error).toBeNull();
    expect(r.data).toMatchObject({
      id: a.p_id,
      empresa_id: EMPRESA_X,
      objetivo_id: OBJ,
      guardia_id: USUARIOS.guardia_x.id,
      registrado_por: USUARIOS.guardia_x.id,
      tipo_novedad_id: T_MEDIA,
      gravedad: "media",
      texto: "Puerta del depósito sin cerrar",
      adjuntos_declarados: 0,
      corrige_a: null,
      lat: -34.6,
      lng: -58.38,
      precision_m: 12,
    });
    expect(r.data.servidor_en).toBeTruthy();
  });

  it("la ubicacion es opcional (sin permiso de GPS igual se registra)", async () => {
    await ingreso(guardiaX);
    const r = await registrar(guardiaX, args());
    expect(r.error).toBeNull();
    expect(r.data).toMatchObject({ lat: null, lng: null, precision_m: null });
  });

  it("el texto se guarda recortado", async () => {
    await ingreso(guardiaX);
    const r = await registrar(guardiaX, args({ p_texto: "   hola   " }));
    expect(r.data.texto).toBe("hola");
  });

  it("reenviar el mismo UUID devuelve la misma fila sin duplicar", async () => {
    await ingreso(guardiaX);
    const a = args();
    const uno = await registrar(guardiaX, a);
    const dos = await registrar(guardiaX, a);
    expect(dos.error).toBeNull();
    expect(dos.data).toEqual(uno.data);
    expect(await filas()).toHaveLength(1);
  });

  it("el reenvio responde ok aunque el turno ya se haya cerrado o el tipo desactivado", async () => {
    await ingreso(guardiaX);
    const a = args();
    await registrar(guardiaX, a);
    await guardiaX.rpc("registrar_fichaje", {
      p_id: randomUUID(),
      p_objetivo_id: OBJ,
      p_tipo: "egreso",
      p_lat: 0,
      p_lng: 0,
      p_precision_m: 10,
      p_dispositivo_en: new Date().toISOString(),
    });
    const otra = await registrar(guardiaX, a);
    expect(otra.error).toBeNull();
    expect(await filas()).toHaveLength(1);
  });

  it("un UUID ya usado por OTRO guardia se rechaza (42501)", async () => {
    await ingreso(guardiaX);
    const a = args();
    await registrar(guardiaX, a);
    await ingreso(guardiaY, OBJ_Y);
    const r = await registrar(guardiaY, { ...a, p_objetivo_id: OBJ_Y });
    expect(r.error?.code).toBe("42501");
  });

  it("la gravedad queda congelada: cambiar el tipo despues no la altera", async () => {
    await ingreso(guardiaX);
    const a = args({ p_tipo_novedad_id: T_OTRA_MEDIA });
    await registrar(guardiaX, a);
    await servicio
      .from("tipo_novedad")
      .update({ gravedad: "critica" })
      .eq("id", T_OTRA_MEDIA);
    const f = await filas();
    expect(f[0].gravedad).toBe("alta");
    await servicio
      .from("tipo_novedad")
      .update({ gravedad: "alta" })
      .eq("id", T_OTRA_MEDIA);
  });
});

describe("registrar_novedad: turno abierto y acceso", () => {
  it("sin turno abierto se rechaza y no crea fila", async () => {
    const r = await registrar(guardiaX, args());
    expect(r.error?.message).toContain("sin_turno_abierto");
    expect(await filas()).toHaveLength(0);
  });

  it("tras el egreso ya no puede registrar", async () => {
    await ingreso(guardiaX);
    await guardiaX.rpc("registrar_fichaje", {
      p_id: randomUUID(),
      p_objetivo_id: OBJ,
      p_tipo: "egreso",
      p_lat: 0,
      p_lng: 0,
      p_precision_m: 10,
      p_dispositivo_en: new Date().toISOString(),
    });
    const r = await registrar(guardiaX, args());
    expect(r.error?.message).toContain("sin_turno_abierto");
  });

  it("con turno en OTRO objetivo se rechaza (objetivo_distinto)", async () => {
    await ingreso(guardiaX, OBJ2);
    const r = await registrar(guardiaX, args({ p_objetivo_id: OBJ }));
    expect(r.error?.message).toContain("objetivo_distinto");
  });

  it("si le quitaron la asignacion con el turno abierto, ya no registra (42501)", async () => {
    await ingreso(guardiaX);
    await servicio
      .from("asignacion_objetivo")
      .delete()
      .eq("objetivo_id", OBJ)
      .eq("guardia_id", USUARIOS.guardia_x.id);
    const r = await registrar(guardiaX, args());
    await servicio.from("asignacion_objetivo").insert({
      guardia_id: USUARIOS.guardia_x.id,
      objetivo_id: OBJ,
      empresa_id: EMPRESA_X,
    });
    expect(r.error?.code).toBe("42501");
    expect(await filas()).toHaveLength(0);
  });

  it.each([
    ["supervisor", () => supervisorX],
    ["admin", () => adminX],
  ] as const)("%s NO puede usar registrar_novedad (42501)", async (_r, c) => {
    const r = await registrar(c(), args());
    expect(r.error?.code).toBe("42501");
  });

  it("un guardia de otra empresa no registra en un objetivo ajeno", async () => {
    await ingreso(guardiaY, OBJ_Y);
    const r = await registrar(guardiaY, args({ p_objetivo_id: OBJ }));
    expect(r.error).not.toBeNull();
    expect(await filas()).toHaveLength(0);
  });

  it("sin sesion no se puede llamar", async () => {
    const { createClient } = await import("@supabase/supabase-js");
    const anon = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321",
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0",
      { auth: { persistSession: false } },
    );
    const r = await registrar(anon, args());
    expect(r.error).not.toBeNull();
  });
});

describe("registrar_novedad: tipo y foto (R5.2, R5.3)", () => {
  it("tipo inactivo se rechaza", async () => {
    await ingreso(guardiaX);
    const r = await registrar(
      guardiaX,
      args({ p_tipo_novedad_id: T_INACTIVO }),
    );
    expect(r.error?.message).toContain("tipo_inactivo");
    expect(await filas()).toHaveLength(0);
  });

  it("tipo de otra empresa o inexistente se rechaza (tipo_invalido)", async () => {
    await ingreso(guardiaX);
    const ajeno = await registrar(guardiaX, args({ p_tipo_novedad_id: T_Y }));
    expect(ajeno.error?.message).toContain("tipo_invalido");
    const nada = await registrar(
      guardiaX,
      args({ p_tipo_novedad_id: randomUUID() }),
    );
    expect(nada.error?.message).toContain("tipo_invalido");
  });

  it("requiere_foto sin fotos declaradas se rechaza", async () => {
    await ingreso(guardiaX);
    const r = await registrar(
      guardiaX,
      args({ p_tipo_novedad_id: T_CRITICA_FOTO, p_adjuntos_declarados: 0 }),
    );
    expect(r.error?.message).toContain("foto_requerida");
    expect(await filas()).toHaveLength(0);
  });

  it("requiere_foto con una foto declarada se acepta y guarda la cantidad", async () => {
    await ingreso(guardiaX);
    const r = await registrar(
      guardiaX,
      args({ p_tipo_novedad_id: T_CRITICA_FOTO, p_adjuntos_declarados: 1 }),
    );
    expect(r.error).toBeNull();
    expect(r.data).toMatchObject({
      gravedad: "critica",
      adjuntos_declarados: 1,
    });
  });

  it("un tipo sin requiere_foto admite 0 a 10 fotos declaradas", async () => {
    await ingreso(guardiaX);
    expect((await registrar(guardiaX, args())).error).toBeNull();
    const diez = await registrar(guardiaX, args({ p_adjuntos_declarados: 10 }));
    expect(diez.error).toBeNull();
  });

  it.each([11, -1])("%i fotos declaradas es invalido", async (n) => {
    await ingreso(guardiaX);
    const r = await registrar(guardiaX, args({ p_adjuntos_declarados: n }));
    expect(r.error?.message).toContain("adjuntos_invalidos");
  });
});

describe("registrar_novedad: validacion de datos", () => {
  it.each(["", "   "])("texto vacio %j se rechaza", async (texto) => {
    await ingreso(guardiaX);
    const r = await registrar(guardiaX, args({ p_texto: texto }));
    expect(r.error?.message).toContain("texto_requerido");
  });

  it("texto de 2000 caracteres se acepta; 2001 se rechaza", async () => {
    await ingreso(guardiaX);
    const ok = await registrar(guardiaX, args({ p_texto: "x".repeat(2000) }));
    expect(ok.error).toBeNull();
    const largo = await registrar(
      guardiaX,
      args({ p_texto: "x".repeat(2001) }),
    );
    expect(largo.error?.message).toContain("texto_demasiado_largo");
  });

  it("sin fecha de dispositivo se rechaza (datos_requeridos, 22023)", async () => {
    await ingreso(guardiaX);
    const r = await registrar(guardiaX, args({ p_dispositivo_en: null }));
    expect(r.error?.code).toBe("22023");
    expect(await filas()).toHaveLength(0);
  });

  it("lat sin lng (o al reves) se rechaza", async () => {
    await ingreso(guardiaX);
    const a = await registrar(guardiaX, args({ p_lat: 1 }));
    expect(a.error?.message).toContain("ubicacion_incompleta");
    const b = await registrar(guardiaX, args({ p_lng: 1 }));
    expect(b.error?.message).toContain("ubicacion_incompleta");
  });

  it("lat fuera de rango se rechaza (23514)", async () => {
    await ingreso(guardiaX);
    const r = await registrar(guardiaX, args({ p_lat: 91, p_lng: 0 }));
    expect(r.error?.code).toBe("23514");
  });

  it("punto de control del mismo objetivo se acepta; de otro objetivo se rechaza", async () => {
    await ingreso(guardiaX);
    const ok = await registrar(guardiaX, args({ p_punto_control_id: PUNTO }));
    expect(ok.error).toBeNull();
    expect(ok.data.punto_control_id).toBe(PUNTO);
    const otro = await registrar(
      guardiaX,
      args({ p_punto_control_id: PUNTO_OTRO }),
    );
    expect(otro.error?.message).toContain("punto_invalido");
  });

  it("ronda inexistente o de otro objetivo se rechaza", async () => {
    await ingreso(guardiaX);
    const r = await registrar(
      guardiaX,
      args({ p_ronda_ejecucion_id: randomUUID() }),
    );
    expect(r.error?.message).toContain("ronda_invalida");
  });

  it("ronda del mismo objetivo se acepta; la de otro objetivo se rechaza", async () => {
    await ingreso(guardiaX);
    const ok = await registrar(
      guardiaX,
      args({ p_ronda_ejecucion_id: RONDA_A }),
    );
    expect(ok.error).toBeNull();
    expect(ok.data.ronda_ejecucion_id).toBe(RONDA_A);
    const otra = await registrar(
      guardiaX,
      args({ p_ronda_ejecucion_id: RONDA_B }),
    );
    expect(otra.error?.message).toContain("ronda_invalida");
  });
});

describe("novedad: inmutabilidad (R5.4)", () => {
  it.each([
    ["guardia", () => guardiaX],
    ["supervisor", () => supervisorX],
    ["admin", () => adminX],
  ] as const)("%s no puede UPDATE ni DELETE", async (_r, c) => {
    const id = await sembrarNovedad(OBJ);
    await c().from("novedad").update({ texto: "Alterada" }).eq("id", id);
    await c().from("novedad").delete().eq("id", id);
    const f = await filas();
    expect(f).toHaveLength(1);
    expect(f[0].texto).toBe("Sembrada");
  });

  it("ni siquiera service_role puede: el trigger lo impide (42501)", async () => {
    const id = await sembrarNovedad(OBJ);
    const u = await servicio
      .from("novedad")
      .update({ texto: "Alterada" })
      .eq("id", id);
    expect(u.error?.code).toBe("42501");
    const d = await servicio.from("novedad").delete().eq("id", id);
    expect(d.error?.code).toBe("42501");
  });

  it.each([
    ["guardia", () => guardiaX],
    ["supervisor", () => supervisorX],
    ["admin", () => adminX],
  ] as const)("%s no puede insertar directo (solo por RPC)", async (_r, c) => {
    const r = await c().from("novedad").insert({
      id: randomUUID(),
      empresa_id: EMPRESA_X,
      objetivo_id: OBJ,
      guardia_id: USUARIOS.guardia_x.id,
      tipo_novedad_id: T_MEDIA,
      gravedad: "media",
      texto: "Directa",
      dispositivo_en: new Date().toISOString(),
      registrado_por: USUARIOS.guardia_x.id,
    });
    expect(r.error?.code).toBe("42501");
  });

  it("un tipo con novedades no se puede borrar fisicamente (R5.1)", async () => {
    await sembrarNovedad(OBJ);
    const r = await adminX.from("tipo_novedad").delete().eq("id", T_MEDIA);
    expect(r.error?.code).toBe("23503");
    const t = await servicio
      .from("tipo_novedad")
      .select("id")
      .eq("id", T_MEDIA);
    expect(t.data).toHaveLength(1);
  });
});

describe("novedad: restricciones de datos (insert directo, sin RPC)", () => {
  const fila = (extra: Record<string, unknown> = {}) => ({
    id: randomUUID(),
    empresa_id: EMPRESA_X,
    objetivo_id: OBJ,
    guardia_id: USUARIOS.guardia_x.id,
    tipo_novedad_id: T_MEDIA,
    gravedad: "media",
    texto: "Directa",
    dispositivo_en: new Date().toISOString(),
    registrado_por: USUARIOS.guardia_x.id,
    ...extra,
  });
  const insertar = (extra: Record<string, unknown>) =>
    servicio.from("novedad").insert(fila(extra));

  it("una fila valida entra (control del resto de los casos)", async () => {
    expect((await insertar({})).error).toBeNull();
    expect(
      (
        await insertar({
          lat: 1,
          lng: 2,
          precision_m: 0,
          adjuntos_declarados: 10,
        })
      ).error,
    ).toBeNull();
  });

  it.each([
    ["texto vacio", { texto: "  " }],
    ["texto de 2001", { texto: "x".repeat(2001) }],
    ["11 fotos declaradas", { adjuntos_declarados: 11 }],
    ["fotos negativas", { adjuntos_declarados: -1 }],
    ["lat fuera de rango", { lat: 91, lng: 0 }],
    ["lng fuera de rango", { lat: 0, lng: 181 }],
    ["lat sin lng", { lat: 1 }],
    ["lng sin lat", { lng: 1 }],
    ["precision negativa", { lat: 0, lng: 0, precision_m: -1 }],
  ])("el CHECK rechaza %s (23514)", async (_caso, extra) => {
    expect((await insertar(extra)).error?.code).toBe("23514");
  });

  it("texto de 2000 entra", async () => {
    expect((await insertar({ texto: "x".repeat(2000) })).error).toBeNull();
  });

  it("gravedad fuera del enum se rechaza (22P02)", async () => {
    expect((await insertar({ gravedad: "gravisima" })).error?.code).toBe(
      "22P02",
    );
  });

  it("las FK compuestas impiden mezclar empresas (23503)", async () => {
    const tipoAjeno = await insertar({ tipo_novedad_id: T_Y });
    expect(tipoAjeno.error?.code).toBe("23503");
    const guardiaAjeno = await insertar({ guardia_id: USUARIOS.guardia_y.id });
    expect(guardiaAjeno.error?.code).toBe("23503");
    const objetivoAjeno = await insertar({ objetivo_id: OBJ_Y });
    expect(objetivoAjeno.error?.code).toBe("23503");
    const deY = await sembrarNovedad(OBJ_Y);
    const correccionAjena = await insertar({ corrige_a: deY });
    expect(correccionAjena.error?.code).toBe("23503");
  });
});

describe("novedad: lectura por rol y objetivo (R1.4)", () => {
  it("el guardia ve las novedades de sus objetivos asignados (propias y de colegas)", async () => {
    const ajena = await sembrarNovedad(OBJ);
    await ingreso(guardiaX);
    const propia = args();
    await registrar(guardiaX, propia);
    const { data } = await guardiaX
      .from("novedad")
      .select("id")
      .eq("objetivo_id", OBJ);
    expect(data?.map((n) => n.id).sort()).toEqual([ajena, propia.p_id].sort());
  });

  it("el guardia NO ve novedades de un objetivo de su empresa que no tiene asignado", async () => {
    await sembrarNovedad(OBJ_NOASIG);
    const { data } = await guardiaX
      .from("novedad")
      .select("id")
      .eq("objetivo_id", OBJ_NOASIG);
    expect(data).toEqual([]);
  });

  it.each([
    ["supervisor", () => supervisorX],
    ["admin", () => adminX],
  ] as const)("%s ve todas las de su empresa", async (_r, c) => {
    await sembrarNovedad(OBJ);
    await sembrarNovedad(OBJ_NOASIG);
    const { data } = await c()
      .from("novedad")
      .select("id, objetivo_id")
      .in("objetivo_id", [OBJ, OBJ_NOASIG]);
    expect(data).toHaveLength(2);
  });

  it("nadie ve las de otra empresa", async () => {
    await sembrarNovedad(OBJ);
    for (const c of [guardiaY, supervisorY]) {
      const { data } = await c
        .from("novedad")
        .select("id")
        .eq("objetivo_id", OBJ);
      expect(data).toEqual([]);
    }
  });

  it("el supervisor de X no ve las de Y", async () => {
    await sembrarNovedad(OBJ_Y);
    const { data } = await supervisorX
      .from("novedad")
      .select("id")
      .eq("objetivo_id", OBJ_Y);
    expect(data).toEqual([]);
  });
});

describe("correcciones con corrige_a (R5.4)", () => {
  it("el guardia corrige su novedad: fila nueva vinculada, original intacta", async () => {
    await ingreso(guardiaX);
    const orig = args({ p_texto: "Texto original" });
    await registrar(guardiaX, orig);
    const corr = args({ p_texto: "Texto corregido", p_corrige_a: orig.p_id });
    const r = await registrar(guardiaX, corr);
    expect(r.error).toBeNull();
    expect(r.data).toMatchObject({ id: corr.p_id, corrige_a: orig.p_id });
    const f = await filas();
    expect(f).toHaveLength(2);
    expect(f.find((n) => n.id === orig.p_id)?.texto).toBe("Texto original");
  });

  it("una novedad solo se corrige una vez (ya_corregida); la cadena sigue sobre la correccion", async () => {
    await ingreso(guardiaX);
    const orig = args();
    await registrar(guardiaX, orig);
    const c1 = args({ p_corrige_a: orig.p_id });
    expect((await registrar(guardiaX, c1)).error).toBeNull();
    const otra = await registrar(guardiaX, args({ p_corrige_a: orig.p_id }));
    expect(otra.error?.message).toContain("ya_corregida");
    const c2 = await registrar(guardiaX, args({ p_corrige_a: c1.p_id }));
    expect(c2.error).toBeNull();
  });

  it("reenviar la misma correccion es idempotente", async () => {
    await ingreso(guardiaX);
    const orig = args();
    await registrar(guardiaX, orig);
    const c = args({ p_corrige_a: orig.p_id });
    await registrar(guardiaX, c);
    const otra = await registrar(guardiaX, c);
    expect(otra.error).toBeNull();
    expect(await filas()).toHaveLength(2);
  });

  it("corregir una novedad de OTRO objetivo se rechaza (42501)", async () => {
    await ingreso(guardiaX, OBJ);
    const ajena = await sembrarNovedad(OBJ2);
    const r = await registrar(guardiaX, args({ p_corrige_a: ajena }));
    expect(r.error?.code).toBe("42501");
  });

  it("corregir una novedad de otra empresa se rechaza (42501) y no crea fila", async () => {
    const deX = await sembrarNovedad(OBJ);
    await ingreso(guardiaY, OBJ_Y);
    const r = await registrar(
      guardiaY,
      args({
        p_objetivo_id: OBJ_Y,
        p_tipo_novedad_id: T_Y,
        p_corrige_a: deX,
      }),
    );
    expect(r.error?.code).toBe("42501");
    expect(await filas(OBJ_Y)).toHaveLength(0);
  });

  it("corregir una novedad inexistente se rechaza (42501)", async () => {
    await ingreso(guardiaX);
    const r = await registrar(guardiaX, args({ p_corrige_a: randomUUID() }));
    expect(r.error?.code).toBe("42501");
  });

  it("el indice unico impide dos correcciones de la misma novedad aun saltando la RPC", async () => {
    const orig = await sembrarNovedad(OBJ);
    await sembrarNovedad(OBJ, { corrige_a: orig });
    const r = await servicio.from("novedad").insert({
      id: randomUUID(),
      empresa_id: EMPRESA_X,
      objetivo_id: OBJ,
      guardia_id: USUARIOS.admin_x.id,
      tipo_novedad_id: T_MEDIA,
      gravedad: "media",
      texto: "Segunda",
      dispositivo_en: new Date().toISOString(),
      registrado_por: USUARIOS.admin_x.id,
      corrige_a: orig,
    });
    expect(r.error?.code).toBe("23505");
  });
});

describe("corregir_novedad: supervisor/admin", () => {
  const corregir = (c: SupabaseClient, extra: Record<string, unknown>) =>
    c.rpc("corregir_novedad", {
      p_id: randomUUID(),
      p_tipo_novedad_id: T_MEDIA,
      p_texto: "Texto corregido por gestion",
      ...extra,
    });

  it.each([
    ["supervisor", () => supervisorX],
    ["admin", () => adminX],
  ] as const)(
    "%s crea una correccion vinculada al autor original",
    async (_r, c) => {
      await ingreso(guardiaX);
      const orig = args({ p_punto_control_id: PUNTO });
      await registrar(guardiaX, orig);
      const r = await corregir(c(), { p_corrige_a: orig.p_id });
      expect(r.error).toBeNull();
      expect(r.data).toMatchObject({
        corrige_a: orig.p_id,
        guardia_id: USUARIOS.guardia_x.id,
        objetivo_id: OBJ,
        punto_control_id: PUNTO,
        texto: "Texto corregido por gestion",
        adjuntos_declarados: 0,
        lat: null,
      });
      expect(r.data.registrado_por).not.toBe(USUARIOS.guardia_x.id);
      const f = await filas();
      expect(f).toHaveLength(2);
      expect(f.find((n) => n.id === orig.p_id)?.texto).toBe(orig.p_texto);
    },
  );

  it("es idempotente por UUID", async () => {
    const orig = await sembrarNovedad(OBJ);
    const id = randomUUID();
    const uno = await corregir(supervisorX, { p_id: id, p_corrige_a: orig });
    const dos = await corregir(supervisorX, { p_id: id, p_corrige_a: orig });
    expect(dos.error).toBeNull();
    expect(dos.data).toEqual(uno.data);
    expect(await filas()).toHaveLength(2);
  });

  it("un guardia NO puede usarla (42501)", async () => {
    const orig = await sembrarNovedad(OBJ);
    const r = await corregir(guardiaX, { p_corrige_a: orig });
    expect(r.error?.code).toBe("42501");
  });

  it("el supervisor de otra empresa no corrige (42501)", async () => {
    const orig = await sembrarNovedad(OBJ);
    const r = await corregir(supervisorY, { p_corrige_a: orig });
    expect(r.error?.code).toBe("42501");
    expect(await filas()).toHaveLength(1);
  });

  it("una novedad solo se corrige una vez", async () => {
    const orig = await sembrarNovedad(OBJ);
    expect(
      (await corregir(supervisorX, { p_corrige_a: orig })).error,
    ).toBeNull();
    const otra = await corregir(adminX, { p_corrige_a: orig });
    expect(otra.error?.message).toContain("ya_corregida");
  });

  it("reusar el UUID de una correccion para OTRA novedad se rechaza (42501)", async () => {
    const a = await sembrarNovedad(OBJ);
    const b = await sembrarNovedad(OBJ);
    const id = randomUUID();
    await corregir(supervisorX, { p_id: id, p_corrige_a: a });
    const r = await corregir(supervisorX, { p_id: id, p_corrige_a: b });
    expect(r.error?.code).toBe("42501");
  });

  it("puede cambiar el tipo a uno activo; uno inactivo solo si ya era el de la original", async () => {
    const orig = await sembrarNovedad(OBJ);
    const inactivo = await corregir(supervisorX, {
      p_corrige_a: orig,
      p_tipo_novedad_id: T_INACTIVO,
    });
    expect(inactivo.error?.message).toContain("tipo_inactivo");
    const activo = await corregir(supervisorX, {
      p_corrige_a: orig,
      p_tipo_novedad_id: T_OTRA_MEDIA,
    });
    expect(activo.error).toBeNull();
    expect(activo.data.gravedad).toBe("alta");
  });

  it("mantener el tipo ya inactivo de la original es valido", async () => {
    const orig = await sembrarNovedad(OBJ, { tipo_novedad_id: T_INACTIVO });
    const r = await corregir(supervisorX, {
      p_corrige_a: orig,
      p_tipo_novedad_id: T_INACTIVO,
    });
    expect(r.error).toBeNull();
  });

  it("tipo de otra empresa o texto vacio se rechazan", async () => {
    const orig = await sembrarNovedad(OBJ);
    const t = await corregir(supervisorX, {
      p_corrige_a: orig,
      p_tipo_novedad_id: T_Y,
    });
    expect(t.error?.message).toContain("tipo_invalido");
    const vacio = await corregir(supervisorX, {
      p_corrige_a: orig,
      p_texto: "  ",
    });
    expect(vacio.error?.message).toContain("texto_requerido");
  });

  it("el texto de la correccion admite 2000 y rechaza 2001", async () => {
    const orig = await sembrarNovedad(OBJ);
    const largo = await corregir(supervisorX, {
      p_corrige_a: orig,
      p_texto: "x".repeat(2001),
    });
    expect(largo.error?.message).toContain("texto_demasiado_largo");
    const justo = await corregir(supervisorX, {
      p_corrige_a: orig,
      p_texto: "x".repeat(2000),
    });
    expect(justo.error).toBeNull();
  });

  it("corregir una novedad inexistente se rechaza (42501)", async () => {
    const r = await corregir(supervisorX, { p_corrige_a: randomUUID() });
    expect(r.error?.code).toBe("42501");
  });
});
