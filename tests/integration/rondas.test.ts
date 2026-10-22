import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createClient } from "@supabase/supabase-js";

import {
  API_ANON_KEY,
  API_URL,
  clientePorUsuario,
  clienteServicio,
  EMPRESA_X,
  EMPRESA_Y,
  USUARIOS,
} from "./helpers";

// Slice 5 (5.3/5.4): plan de rondas, puntos ordenados y ejecuciones (snapshot, idempotencia, RLS).

const OBJ_A = "dddddddd-0000-0000-0000-00000000000a"; // X, guardia_x asignado
const OBJ_B = "dddddddd-0000-0000-0000-00000000000b"; // X, sin asignar
const OBJ_Y = "dddddddd-0000-0000-0000-00000000000c"; // Y
const PA1 = "eeeeeeee-0000-0000-0000-0000000000a1";
const PA2 = "eeeeeeee-0000-0000-0000-0000000000a2";
const PA_INACTIVO = "eeeeeeee-0000-0000-0000-0000000000a3";
const PB1 = "eeeeeeee-0000-0000-0000-0000000000b1";
const PY1 = "eeeeeeee-0000-0000-0000-0000000000c1";
const PLAN_A = "ffffffff-0000-0000-0000-00000000000a";
const PLAN_B = "ffffffff-0000-0000-0000-00000000000b";
const PLAN_Y = "ffffffff-0000-0000-0000-00000000000c";
const PLAN_VACIO = "ffffffff-0000-0000-0000-00000000000d"; // sin puntos
const OBJETIVOS = [OBJ_A, OBJ_B, OBJ_Y];

const servicio = clienteServicio();

const plan = (extra: Record<string, unknown> = {}) => ({
  empresa_id: EMPRESA_X,
  objetivo_id: OBJ_A,
  nombre: "Plan nuevo",
  frecuencia: "cada_n_horas",
  cada_n_horas: 2,
  hora_inicio: "08:00",
  ventana_min: 30,
  tolerancia_min: 5,
  orden_obligatorio: false,
  activo: true,
  hora_fin: null,
  horarios: null,
  ...extra,
});

const T0 = "2026-10-21T11:00:00.000Z";
const T1 = "2026-10-21T13:00:00.000Z";
const T2 = "2026-10-21T15:00:00.000Z";
const T3 = "2026-10-21T17:00:00.000Z";

async function limpiar() {
  await servicio.from("ronda_ejecucion").delete().in("objetivo_id", OBJETIVOS);
  await servicio.from("plan_ronda_punto").delete().in("objetivo_id", OBJETIVOS);
  await servicio.from("plan_ronda").delete().in("objetivo_id", OBJETIVOS);
  await servicio.from("punto_control").delete().in("objetivo_id", OBJETIVOS);
  await servicio
    .from("asignacion_objetivo")
    .delete()
    .in("objetivo_id", OBJETIVOS);
  await servicio.from("objetivo").delete().in("id", OBJETIVOS);
}

const punto = (id: string, objetivo: string, empresa: string, extra = {}) => ({
  id,
  empresa_id: empresa,
  objetivo_id: objetivo,
  nombre: `Punto ${id.slice(-2)}`,
  lat: -34.6,
  lng: -58.4,
  activo: true,
  ...extra,
});

beforeAll(async () => {
  await limpiar();
  const o = await servicio.from("objetivo").insert([
    { id: OBJ_A, empresa_id: EMPRESA_X, nombre: "Rondas A" },
    { id: OBJ_B, empresa_id: EMPRESA_X, nombre: "Rondas B" },
    { id: OBJ_Y, empresa_id: EMPRESA_Y, nombre: "Rondas Y" },
  ]);
  expect(o.error).toBeNull();
  const a = await servicio.from("asignacion_objetivo").insert({
    guardia_id: USUARIOS.guardia_x.id,
    objetivo_id: OBJ_A,
    empresa_id: EMPRESA_X,
  });
  expect(a.error).toBeNull();
  const p = await servicio
    .from("punto_control")
    .insert([
      punto(PA1, OBJ_A, EMPRESA_X, { nombre: "Entrada" }),
      punto(PA2, OBJ_A, EMPRESA_X, { nombre: "Fondo" }),
      punto(PA_INACTIVO, OBJ_A, EMPRESA_X, { activo: false }),
      punto(PB1, OBJ_B, EMPRESA_X),
      punto(PY1, OBJ_Y, EMPRESA_Y),
    ]);
  expect(p.error).toBeNull();
  const pl = await servicio.from("plan_ronda").insert([
    plan({ id: PLAN_A, nombre: "Plan A", orden_obligatorio: true }),
    plan({
      id: PLAN_B,
      objetivo_id: OBJ_B,
      nombre: "Plan B",
      frecuencia: "horarios_fijos",
      cada_n_horas: null,
      hora_inicio: null,
      horarios: ["22:00", "02:00"],
    }),
    plan({ id: PLAN_Y, empresa_id: EMPRESA_Y, objetivo_id: OBJ_Y }),
    plan({ id: PLAN_VACIO, nombre: "Sin puntos" }),
  ]);
  expect(pl.error).toBeNull();
  const pp = await servicio.from("plan_ronda_punto").insert(
    [
      [PLAN_A, PA1, 1, OBJ_A],
      [PLAN_A, PA2, 2, OBJ_A],
      [PLAN_B, PB1, 1, OBJ_B],
    ].map(([plan_ronda_id, punto_control_id, orden, objetivo_id]) => ({
      plan_ronda_id,
      punto_control_id,
      orden,
      objetivo_id,
      empresa_id: EMPRESA_X,
    })),
  );
  expect(pp.error).toBeNull();
});

afterAll(limpiar);

describe("plan_ronda: lectura por rol (R1.4)", () => {
  it("guardia solo ve planes de objetivos asignados", async () => {
    const c = await clientePorUsuario("guardia_x");
    const r = await c.from("plan_ronda").select("id");
    expect(r.data?.map((f) => f.id).sort()).toEqual([PLAN_A, PLAN_VACIO]);
  });

  it("supervisor ve todos los planes de su empresa y ninguno de la otra", async () => {
    const x = await clientePorUsuario("supervisor_x");
    const y = await clientePorUsuario("supervisor_y");
    const rx = await x.from("plan_ronda").select("id");
    const ry = await y.from("plan_ronda").select("id");
    expect(rx.data?.map((f) => f.id).sort()).toEqual(
      [PLAN_A, PLAN_B, PLAN_VACIO].sort(),
    );
    expect(ry.data?.map((f) => f.id)).toEqual([PLAN_Y]);
  });

  it("guardia de otra empresa no ve nada", async () => {
    const c = await clientePorUsuario("guardia_y");
    const r = await c.from("plan_ronda").select("id");
    expect(r.data).toEqual([]);
  });

  it("guardia ve los puntos del plan asignado y no los de otros", async () => {
    const g = await clientePorUsuario("guardia_x");
    const s = await clientePorUsuario("supervisor_y");
    const rg = await g.from("plan_ronda_punto").select("punto_control_id");
    const rs = await s.from("plan_ronda_punto").select("punto_control_id");
    expect(rg.data?.map((f) => f.punto_control_id).sort()).toEqual([PA1, PA2]);
    expect(rs.data).toEqual([]);
  });
});

describe("plan_ronda: escritura (supervisor/admin, sin DELETE)", () => {
  it.each(["supervisor_x", "admin_x"] as const)(
    "%s puede crear planes de su empresa",
    async (clave) => {
      const c = await clientePorUsuario(clave);
      const r = await c
        .from("plan_ronda")
        .insert(plan({ nombre: `Creado por ${clave}` }));
      expect(r.error).toBeNull();
    },
  );

  it("guardia no puede crear planes", async () => {
    const c = await clientePorUsuario("guardia_x");
    const r = await c.from("plan_ronda").insert(plan());
    expect(r.error).not.toBeNull();
  });

  it("supervisor de Y no puede crear planes en X (empresa_id o objetivo ajeno)", async () => {
    const c = await clientePorUsuario("supervisor_y");
    const conEmpresaX = await c.from("plan_ronda").insert(plan());
    const conObjetivoX = await c
      .from("plan_ronda")
      .insert(plan({ empresa_id: EMPRESA_Y }));
    expect(conEmpresaX.error).not.toBeNull();
    expect(conObjetivoX.error).not.toBeNull();
  });

  it("supervisor edita y desactiva (baja logica) pero no mueve de objetivo", async () => {
    const c = await clientePorUsuario("supervisor_x");
    const ok = await c
      .from("plan_ronda")
      .update({ tolerancia_min: 7, activo: false })
      .eq("id", PLAN_VACIO)
      .select("id");
    expect(ok.data).toHaveLength(1);
    const mover = await c
      .from("plan_ronda")
      .update({ objetivo_id: OBJ_B })
      .eq("id", PLAN_VACIO);
    expect(mover.error).not.toBeNull();
    await servicio
      .from("plan_ronda")
      .update({ tolerancia_min: 5, activo: true })
      .eq("id", PLAN_VACIO);
  });

  it("guardia y supervisor de otra empresa no pueden editar", async () => {
    for (const clave of ["guardia_x", "supervisor_y"] as const) {
      const c = await clientePorUsuario(clave);
      const r = await c
        .from("plan_ronda")
        .update({ nombre: "hack" })
        .eq("id", PLAN_A)
        .select("id");
      expect(r.data ?? []).toHaveLength(0);
    }
    const { data } = await servicio
      .from("plan_ronda")
      .select("nombre")
      .eq("id", PLAN_A)
      .single();
    expect(data?.nombre).toBe("Plan A");
  });

  it.each(["supervisor_x", "admin_x", "guardia_x"] as const)(
    "%s no puede borrar planes",
    async (clave) => {
      // Plan sin dependientes: si hubiera politica DELETE, la FK no lo taparia.
      const c = await clientePorUsuario(clave);
      const r = await c
        .from("plan_ronda")
        .delete()
        .eq("id", PLAN_VACIO)
        .select();
      expect(r.data ?? []).toHaveLength(0);
      const { data } = await servicio
        .from("plan_ronda")
        .select("id")
        .eq("id", PLAN_VACIO);
      expect(data).toHaveLength(1);
    },
  );
});

describe("plan_ronda: CHECK de coherencia de frecuencia (R4.1)", () => {
  const invalidos: [string, Record<string, unknown>][] = [
    ["cada_n_horas sin hora_inicio", { hora_inicio: null }],
    ["cada_n_horas = 0", { cada_n_horas: 0 }],
    ["cada_n_horas > 24", { cada_n_horas: 25 }],
    ["cada_n_horas nulo", { cada_n_horas: null }],
    ["hora_fin igual a hora_inicio", { hora_fin: "08:00" }],
    ["cada_n_horas con horarios", { horarios: ["10:00"] }],
    [
      "horarios_fijos sin horarios",
      { frecuencia: "horarios_fijos", cada_n_horas: null, hora_inicio: null },
    ],
    [
      "horarios_fijos con horarios vacios",
      {
        frecuencia: "horarios_fijos",
        cada_n_horas: null,
        hora_inicio: null,
        horarios: [],
      },
    ],
    [
      "horarios_fijos con cada_n_horas",
      { frecuencia: "horarios_fijos", horarios: ["10:00"], hora_inicio: null },
    ],
    ["ventana_min = 0", { ventana_min: 0 }],
    ["tolerancia negativa", { tolerancia_min: -1 }],
    ["nombre en blanco", { nombre: "   " }],
  ];
  it.each(invalidos)("rechaza %s", async (_n, extra) => {
    const r = await servicio.from("plan_ronda").insert(plan(extra));
    expect(r.error).not.toBeNull();
  });

  it("acepta una ventana activa con hora_fin distinta", async () => {
    const r = await servicio
      .from("plan_ronda")
      .insert(plan({ hora_fin: "20:00" }));
    expect(r.error).toBeNull();
  });
});

describe("plan_ronda_punto: puntos ordenados (guardar_puntos_plan)", () => {
  const ordenActual = async () => {
    const { data } = await servicio
      .from("plan_ronda_punto")
      .select("punto_control_id, orden")
      .eq("plan_ronda_id", PLAN_A)
      .order("orden");
    return data?.map((f) => f.punto_control_id);
  };

  it("supervisor reordena y quita puntos de forma atomica", async () => {
    const c = await clientePorUsuario("supervisor_x");
    const r1 = await c.rpc("guardar_puntos_plan", {
      p_plan_id: PLAN_A,
      p_puntos: [PA2, PA1],
    });
    expect(r1.error).toBeNull();
    expect(await ordenActual()).toEqual([PA2, PA1]);
    const r2 = await c.rpc("guardar_puntos_plan", {
      p_plan_id: PLAN_A,
      p_puntos: [PA1],
    });
    expect(r2.error).toBeNull();
    expect(await ordenActual()).toEqual([PA1]);
    await c.rpc("guardar_puntos_plan", {
      p_plan_id: PLAN_A,
      p_puntos: [PA1, PA2],
    });
    expect(await ordenActual()).toEqual([PA1, PA2]);
  });

  it("rechaza puntos de otro objetivo, inactivos, duplicados o ajenos", async () => {
    const c = await clientePorUsuario("supervisor_x");
    const casos: [string[], RegExp][] = [
      [[PA1, PB1], /punto_invalido/],
      [[PA1, PA_INACTIVO], /punto_invalido/],
      [[PA1, PA1], /puntos_duplicados/],
      [[PY1], /punto_invalido/],
    ];
    for (const [p_puntos, mensaje] of casos) {
      const r = await c.rpc("guardar_puntos_plan", {
        p_plan_id: PLAN_A,
        p_puntos,
      });
      expect(r.error?.message, JSON.stringify(p_puntos)).toMatch(mensaje);
    }
    expect(await ordenActual()).toEqual([PA1, PA2]);
  });

  it("guardia y supervisor de otra empresa no pueden cambiar los puntos", async () => {
    for (const clave of ["guardia_x", "supervisor_y"] as const) {
      const c = await clientePorUsuario(clave);
      for (const p_puntos of [[PA2], []]) {
        const r = await c.rpc("guardar_puntos_plan", {
          p_plan_id: PLAN_A,
          p_puntos,
        });
        expect(r.error, clave + JSON.stringify(p_puntos)).not.toBeNull();
      }
    }
    const inexistente = await (
      await clientePorUsuario("supervisor_x")
    ).rpc("guardar_puntos_plan", {
      p_plan_id: "00000000-0000-0000-0000-000000000000",
      p_puntos: [],
    });
    expect(inexistente.error?.message).toMatch(/plan no encontrado/);
    expect(await ordenActual()).toEqual([PA1, PA2]);
  });

  it("la tabla no admite UPDATE directo ni INSERT de guardia o duplicado de orden", async () => {
    const s = await clientePorUsuario("supervisor_x");
    const upd = await s
      .from("plan_ronda_punto")
      .update({ orden: 9 }) // una sola fila: sin choque con UNIQUE (plan, orden)
      .eq("plan_ronda_id", PLAN_A)
      .eq("punto_control_id", PA1)
      .select();
    expect(upd.data ?? []).toHaveLength(0);
    const fila = {
      plan_ronda_id: PLAN_VACIO,
      objetivo_id: OBJ_A,
      empresa_id: EMPRESA_X,
    };
    const g = await clientePorUsuario("guardia_x");
    const ins = await g
      .from("plan_ronda_punto")
      .insert({ ...fila, punto_control_id: PA1, orden: 1 });
    expect(ins.error).not.toBeNull();
    const ok = await s
      .from("plan_ronda_punto")
      .insert({ ...fila, punto_control_id: PA1, orden: 1 });
    expect(ok.error).toBeNull();
    const dup = await s
      .from("plan_ronda_punto")
      .insert({ ...fila, punto_control_id: PA2, orden: 1 });
    expect(dup.error).not.toBeNull();
    const y = await clientePorUsuario("supervisor_y");
    const ajeno = await y
      .from("plan_ronda_punto")
      .insert({ ...fila, punto_control_id: PA2, orden: 2 });
    expect(ajeno.error).not.toBeNull();
    await servicio
      .from("plan_ronda_punto")
      .delete()
      .eq("plan_ronda_id", PLAN_VACIO);
    for (const clave of ["guardia_x", "supervisor_y"] as const) {
      const c = await clientePorUsuario(clave);
      const del = await c
        .from("plan_ronda_punto")
        .delete()
        .eq("plan_ronda_id", PLAN_A)
        .select();
      expect(del.data ?? [], clave).toHaveLength(0);
    }
    expect(await ordenActual()).toEqual([PA1, PA2]);
  });

  it("la FK compuesta impide un punto de otro objetivo aun con service_role", async () => {
    const r = await servicio.from("plan_ronda_punto").insert({
      plan_ronda_id: PLAN_A,
      punto_control_id: PB1,
      objetivo_id: OBJ_A,
      empresa_id: EMPRESA_X,
      orden: 5,
    });
    expect(r.error).not.toBeNull();
  });
});

describe("ronda_ejecucion: generacion idempotente con snapshot", () => {
  const generar = (inicios: string[], planId = PLAN_A) =>
    servicio.rpc("insertar_ejecuciones", {
      p_plan_id: planId,
      p_inicios: inicios,
    });
  const filas = async (planId = PLAN_A) => {
    const { data } = await servicio
      .from("ronda_ejecucion")
      .select("*")
      .eq("plan_ronda_id", planId)
      .order("programada_inicio");
    return data ?? [];
  };

  it("crea ejecuciones pendientes con snapshot y ventana_fin = inicio + ventana + tolerancia", async () => {
    // El orden pedido difiere del de la clave primaria y de insercion: el snapshot debe ordenar por 'orden'.
    await servicio
      .from("plan_ronda_punto")
      .delete()
      .eq("plan_ronda_id", PLAN_A);
    await servicio.from("plan_ronda_punto").insert(
      [
        [PA1, 2],
        [PA2, 1],
      ].map(([punto_control_id, orden]) => ({
        plan_ronda_id: PLAN_A,
        punto_control_id,
        orden,
        objetivo_id: OBJ_A,
        empresa_id: EMPRESA_X,
      })),
    );
    const r = await generar([T0, T1]);
    expect(r.data).toBe(2);
    const [e] = await filas();
    expect(e.estado).toBe("pendiente");
    expect(e.sincronizada_tarde).toBe(false);
    expect(e.objetivo_id).toBe(OBJ_A);
    expect(e.empresa_id).toBe(EMPRESA_X);
    expect(new Date(e.ventana_fin).toISOString()).toBe(
      "2026-10-21T11:35:00.000Z",
    );
    expect(e.snapshot).toMatchObject({
      nombre: "Plan A",
      orden_obligatorio: true,
      ventana_min: 30,
      tolerancia_min: 5,
    });
    expect(
      e.snapshot.puntos.map(
        (p: { punto_control_id: string; orden: number }) => [
          p.orden,
          p.punto_control_id,
        ],
      ),
    ).toEqual([
      [1, PA2],
      [2, PA1],
    ]);
  });

  it("regenerar no duplica ni modifica (ON CONFLICT DO NOTHING)", async () => {
    const antes = await filas();
    const r = await generar([T0, T1]);
    expect(r.data).toBe(0);
    const parcial = await generar([T1, T2]);
    expect(parcial.data).toBe(1); // solo T2 es nueva
    const despues = await filas();
    expect(despues).toHaveLength(3);
    expect(despues.slice(0, 2)).toEqual(antes);
  });

  it("dos generaciones concurrentes dejan una sola fila por inicio", async () => {
    await Promise.all([generar([T3]), generar([T3]), generar([T3, T3])]);
    const { data } = await servicio
      .from("ronda_ejecucion")
      .select("id")
      .eq("plan_ronda_id", PLAN_A)
      .eq("programada_inicio", T3);
    expect(data).toHaveLength(1);
  });

  it("editar el plan no altera las ejecuciones ya generadas (R4.2)", async () => {
    const antes = await filas();
    const s = await clientePorUsuario("supervisor_x");
    await s
      .from("plan_ronda")
      .update({
        nombre: "Plan A editado",
        tolerancia_min: 20,
        ventana_min: 60,
        orden_obligatorio: false,
      })
      .eq("id", PLAN_A);
    await s.rpc("guardar_puntos_plan", { p_plan_id: PLAN_A, p_puntos: [PA2] });
    // regenerar con los mismos inicios tampoco las toca
    await generar([T0, T1, T2, T3]);
    expect(await filas()).toEqual(antes);
    // una ejecucion nueva usa la configuracion vigente
    await generar(["2026-10-22T11:00:00.000Z"]);
    const nueva = (await filas()).at(-1);
    expect(nueva?.snapshot).toMatchObject({
      nombre: "Plan A editado",
      orden_obligatorio: false,
      ventana_min: 60,
      tolerancia_min: 20,
    });
    expect(nueva?.snapshot.puntos).toHaveLength(1);
    expect(new Date(nueva!.ventana_fin).toISOString()).toBe(
      "2026-10-22T12:20:00.000Z",
    );
    await servicio
      .from("plan_ronda")
      .update({
        nombre: "Plan A",
        tolerancia_min: 5,
        ventana_min: 30,
        orden_obligatorio: true,
      })
      .eq("id", PLAN_A);
    await s.rpc("guardar_puntos_plan", {
      p_plan_id: PLAN_A,
      p_puntos: [PA1, PA2],
    });
  });

  it("no genera para planes inactivos, sin puntos o de objetivos inactivos", async () => {
    await servicio
      .from("plan_ronda")
      .update({ activo: false })
      .eq("id", PLAN_B);
    const inactivo = await generar([T0], PLAN_B);
    await servicio.from("plan_ronda").update({ activo: true }).eq("id", PLAN_B);
    await servicio.from("objetivo").update({ activo: false }).eq("id", OBJ_B);
    const objetivoInactivo = await generar([T0], PLAN_B);
    await servicio.from("objetivo").update({ activo: true }).eq("id", OBJ_B);
    const sinPuntos = await generar([T0], PLAN_VACIO);
    expect([inactivo.data, objetivoInactivo.data, sinPuntos.data]).toEqual([
      0, 0, 0,
    ]);
    const conPuntos = await generar([T0], PLAN_B);
    expect(conPuntos.data).toBe(1);
  });

  it("la clave (plan, inicio) es unica incluso para escrituras directas", async () => {
    const [e] = await filas();
    const r = await servicio.from("ronda_ejecucion").insert({
      empresa_id: EMPRESA_X,
      plan_ronda_id: PLAN_A,
      objetivo_id: OBJ_A,
      programada_inicio: e.programada_inicio,
      ventana_fin: e.ventana_fin,
      snapshot: {},
    });
    expect(r.error).not.toBeNull();
  });

  it("ventana_fin debe ser posterior al inicio", async () => {
    const r = await servicio.from("ronda_ejecucion").insert({
      empresa_id: EMPRESA_X,
      plan_ronda_id: PLAN_A,
      objetivo_id: OBJ_A,
      programada_inicio: "2026-12-01T10:00:00.000Z",
      ventana_fin: "2026-12-01T10:00:00.000Z",
      snapshot: {},
    });
    expect(r.error).not.toBeNull();
  });
});

describe("ronda_ejecucion: acceso por rol", () => {
  it("anon no puede ejecutar insertar_ejecuciones", async () => {
    const anon = createClient(API_URL, API_ANON_KEY);
    const r = await anon.rpc("insertar_ejecuciones", {
      p_plan_id: PLAN_A,
      p_inicios: ["2026-10-30T10:00:00.000Z"],
    });
    expect(r.error).not.toBeNull();
  });

  it("solo service_role puede ejecutar insertar_ejecuciones", async () => {
    for (const clave of ["supervisor_x", "admin_x", "guardia_x"] as const) {
      const c = await clientePorUsuario(clave);
      const r = await c.rpc("insertar_ejecuciones", {
        p_plan_id: PLAN_A,
        p_inicios: ["2026-10-30T10:00:00.000Z"],
      });
      expect(r.error, clave).not.toBeNull();
    }
  });

  it("guardia ve solo ejecuciones de objetivos asignados; supervisor de otra empresa, ninguna", async () => {
    const g = await clientePorUsuario("guardia_x");
    const y = await clientePorUsuario("supervisor_y");
    const x = await clientePorUsuario("supervisor_x");
    const rg = await g.from("ronda_ejecucion").select("objetivo_id");
    const ry = await y.from("ronda_ejecucion").select("id");
    const rx = await x.from("ronda_ejecucion").select("objetivo_id");
    expect(new Set(rg.data?.map((f) => f.objetivo_id))).toEqual(
      new Set([OBJ_A]),
    );
    expect(ry.data).toEqual([]);
    expect(new Set(rx.data?.map((f) => f.objetivo_id))).toEqual(
      new Set([OBJ_A, OBJ_B]),
    );
  });

  it.each(["supervisor_x", "admin_x", "guardia_x"] as const)(
    "%s no puede insertar, actualizar ni borrar ejecuciones",
    async (clave) => {
      const c = await clientePorUsuario(clave);
      const ins = await c.from("ronda_ejecucion").insert({
        empresa_id: EMPRESA_X,
        plan_ronda_id: PLAN_A,
        objetivo_id: OBJ_A,
        programada_inicio: "2026-11-01T10:00:00.000Z",
        ventana_fin: "2026-11-01T11:00:00.000Z",
        snapshot: {},
      });
      expect(ins.error).not.toBeNull();
      const upd = await c
        .from("ronda_ejecucion")
        .update({ estado: "completa", sincronizada_tarde: true })
        .eq("plan_ronda_id", PLAN_A)
        .select();
      expect(upd.data ?? []).toHaveLength(0);
      const del = await c
        .from("ronda_ejecucion")
        .delete()
        .eq("plan_ronda_id", PLAN_A)
        .select();
      expect(del.data ?? []).toHaveLength(0);
      const { data } = await servicio
        .from("ronda_ejecucion")
        .select("estado, sincronizada_tarde")
        .eq("plan_ronda_id", PLAN_A);
      expect(data!.length).toBeGreaterThan(0);
      expect(
        data!.every((f) => f.estado === "pendiente" && !f.sincronizada_tarde),
      ).toBe(true);
    },
  );
});
