import { randomUUID } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  API_ANON_KEY,
  API_URL,
  clientePorUsuario,
  clienteServicio,
  EMPRESA_X,
  EMPRESA_Y,
  sqlAdmin,
  USUARIOS,
} from "./helpers";

// puntos_escaneados: progreso de una ronda visible para quien puede verla, aunque los
// escaneos sean de otro guardia (la RLS de escaneo solo deja leer los propios).

const OBJ = "bbbbbbbb-0000-0000-0000-0000000007a1"; // X, asignado a guardia_x
const OBJ_NOASIG = "bbbbbbbb-0000-0000-0000-0000000007a2"; // X, sin asignar
const OBJ_Y = "bbbbbbbb-0000-0000-0000-0000000007a3"; // Y
const PLAN = "cccccccc-0000-0000-0000-0000000007b1";
const PLAN_NOASIG = "cccccccc-0000-0000-0000-0000000007b2";
const PLAN_Y = "cccccccc-0000-0000-0000-0000000007b3";
const P1 = "dddddddd-0000-0000-0000-0000000007c1";
const P2 = "dddddddd-0000-0000-0000-0000000007c2";
const P3 = "dddddddd-0000-0000-0000-0000000007c3";
const P_NOASIG = "dddddddd-0000-0000-0000-0000000007c4";
const P_Y = "dddddddd-0000-0000-0000-0000000007c5";
const OBJETIVOS = [OBJ, OBJ_NOASIG, OBJ_Y];
const lista = (ids: string[]) => ids.map((i) => `'${i}'`).join(",");

const servicio = clienteServicio();
let guardiaX: SupabaseClient;
let guardiaY: SupabaseClient;
let supervisorX: SupabaseClient;
let supervisorY: SupabaseClient;
let ronda: string;
let rondaNoAsig: string;
let rondaY: string;

function limpiar() {
  sqlAdmin(`
    delete from public.escaneo where qr_token_leido like '%s7-%';
    delete from public.ronda_ejecucion where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.plan_ronda_punto where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.plan_ronda where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.punto_control where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.asignacion_objetivo where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.objetivo where id in (${lista(OBJETIVOS)});
  `);
}

async function ejecucion(plan: string) {
  const inicio = new Date(Date.now() - 180_000).toISOString();
  await servicio.rpc("insertar_ejecuciones", {
    p_plan_id: plan,
    p_inicios: [inicio],
  });
  const r = await servicio
    .from("ronda_ejecucion")
    .select("id")
    .eq("plan_ronda_id", plan)
    .single();
  return r.data!.id as string;
}

const escaneo = (
  rondaId: string,
  punto: string,
  valido: boolean,
  guardia: string,
  empresa = EMPRESA_X,
) => ({
  id: randomUUID(),
  empresa_id: empresa,
  ronda_ejecucion_id: rondaId,
  punto_control_id: punto,
  qr_token_leido: "tok-s7-x",
  guardia_id: guardia,
  dispositivo_en: new Date().toISOString(),
  lat: 0,
  lng: 0,
  precision_m: 1,
  valido,
  motivos: valido ? [] : ["fuera_de_radio"],
});

const progreso = async (c: SupabaseClient, ids: string[]) =>
  (await c.rpc("puntos_escaneados", { p_ejecuciones: ids })) as {
    data: { ronda_ejecucion_id: string; punto_control_id: string }[] | null;
    error: { message: string } | null;
  };

beforeAll(async () => {
  limpiar();
  await servicio.from("objetivo").insert([
    { id: OBJ, empresa_id: EMPRESA_X, nombre: "S7-1" },
    { id: OBJ_NOASIG, empresa_id: EMPRESA_X, nombre: "S7-2" },
    { id: OBJ_Y, empresa_id: EMPRESA_Y, nombre: "S7-Y" },
  ]);
  await servicio.from("asignacion_objetivo").insert([
    {
      guardia_id: USUARIOS.guardia_x.id,
      objetivo_id: OBJ,
      empresa_id: EMPRESA_X,
    },
    {
      guardia_id: USUARIOS.guardia_y.id,
      objetivo_id: OBJ_Y,
      empresa_id: EMPRESA_Y,
    },
  ]);
  const pt = (id: string, obj: string, emp: string, tok: string) => ({
    id,
    empresa_id: emp,
    objetivo_id: obj,
    nombre: `P-${tok}`,
    lat: 0,
    lng: 0,
    qr_token: `tok-s7-${tok}`,
  });
  await servicio
    .from("punto_control")
    .insert([
      pt(P1, OBJ, EMPRESA_X, "1"),
      pt(P2, OBJ, EMPRESA_X, "2"),
      pt(P3, OBJ, EMPRESA_X, "3"),
      pt(P_NOASIG, OBJ_NOASIG, EMPRESA_X, "n"),
      pt(P_Y, OBJ_Y, EMPRESA_Y, "y"),
    ]);
  const plan = (id: string, obj: string, emp: string) => ({
    id,
    empresa_id: emp,
    objetivo_id: obj,
    nombre: "plan",
    frecuencia: "horarios_fijos",
    horarios: ["08:00"],
    ventana_min: 10,
    tolerancia_min: 5,
  });
  await servicio
    .from("plan_ronda")
    .insert([
      plan(PLAN, OBJ, EMPRESA_X),
      plan(PLAN_NOASIG, OBJ_NOASIG, EMPRESA_X),
      plan(PLAN_Y, OBJ_Y, EMPRESA_Y),
    ]);
  const pp = (p: string, pt: string, obj: string, emp: string, o: number) => ({
    plan_ronda_id: p,
    punto_control_id: pt,
    objetivo_id: obj,
    empresa_id: emp,
    orden: o,
  });
  const r = await servicio
    .from("plan_ronda_punto")
    .insert([
      pp(PLAN, P1, OBJ, EMPRESA_X, 1),
      pp(PLAN, P2, OBJ, EMPRESA_X, 2),
      pp(PLAN, P3, OBJ, EMPRESA_X, 3),
      pp(PLAN_NOASIG, P_NOASIG, OBJ_NOASIG, EMPRESA_X, 1),
      pp(PLAN_Y, P_Y, OBJ_Y, EMPRESA_Y, 1),
    ]);
  expect(r.error).toBeNull();
  ronda = await ejecucion(PLAN);
  rondaNoAsig = await ejecucion(PLAN_NOASIG);
  rondaY = await ejecucion(PLAN_Y);
  // P1: valido por OTRO usuario (supervisor_x como autor); P2: invalido; P3: sin escanear.
  const ins = await servicio
    .from("escaneo")
    .insert([
      escaneo(ronda, P1, true, USUARIOS.supervisor_x.id),
      escaneo(ronda, P2, false, USUARIOS.guardia_x.id),
      escaneo(rondaNoAsig, P_NOASIG, true, USUARIOS.supervisor_x.id),
      escaneo(rondaY, P_Y, true, USUARIOS.guardia_y.id, EMPRESA_Y),
    ]);
  expect(ins.error).toBeNull();
  [guardiaX, guardiaY, supervisorX, supervisorY] = await Promise.all([
    clientePorUsuario("guardia_x"),
    clientePorUsuario("guardia_y"),
    clientePorUsuario("supervisor_x"),
    clientePorUsuario("supervisor_y"),
  ]);
});

afterAll(() => limpiar());

describe("puntos_escaneados", () => {
  it("el guardia asignado ve los puntos VALIDOS aunque los haya escaneado otro", async () => {
    const r = await progreso(guardiaX, [ronda]);
    expect(r.error).toBeNull();
    expect(r.data).toEqual([
      { ronda_ejecucion_id: ronda, punto_control_id: P1 },
    ]);
  });

  it("no incluye escaneos invalidos", async () => {
    const r = await progreso(guardiaX, [ronda]);
    expect(r.data?.map((x) => x.punto_control_id)).not.toContain(P2);
  });

  it("devuelve varias rondas a la vez y descarta las no visibles", async () => {
    const r = await progreso(guardiaX, [ronda, rondaNoAsig, rondaY]);
    expect(r.data).toEqual([
      { ronda_ejecucion_id: ronda, punto_control_id: P1 },
    ]);
  });

  it("supervisor y admin de la empresa ven cualquier ronda de su empresa", async () => {
    const r = await progreso(supervisorX, [ronda, rondaNoAsig, rondaY]);
    expect((r.data ?? []).map((x) => x.ronda_ejecucion_id).sort()).toEqual(
      [ronda, rondaNoAsig].sort(),
    );
  });

  it("otra empresa no ve nada", async () => {
    expect((await progreso(guardiaY, [ronda])).data).toEqual([]);
    expect((await progreso(supervisorY, [ronda, rondaNoAsig])).data).toEqual(
      [],
    );
    expect(
      (await progreso(supervisorY, [rondaY])).data?.map(
        (x) => x.punto_control_id,
      ),
    ).toEqual([P_Y]);
  });

  it("ids inexistentes o lista vacia devuelven vacio", async () => {
    expect((await progreso(guardiaX, [randomUUID()])).data).toEqual([]);
    expect((await progreso(guardiaX, [])).data).toEqual([]);
  });

  it("anon no puede ejecutarla", async () => {
    const { createClient } = await import("@supabase/supabase-js");
    const anon = createClient(API_URL, API_ANON_KEY);
    const r = await progreso(anon, [ronda]);
    expect(r.error).not.toBeNull();
  });
});
