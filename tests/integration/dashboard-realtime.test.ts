import { randomUUID } from "node:crypto";

import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import {
  clientePorUsuario,
  clienteServicio,
  EMPRESA_X,
  EMPRESA_Y,
  sqlAdmin,
  USUARIOS,
  type ClaveUsuario,
} from "./helpers";

// Supabase Realtime (postgres_changes) respeta la RLS del suscriptor (R7.2, R1.3): cada
// usuario recibe solo los cambios que su empresa (y, para un guardia, su asignacion) le deja
// ver. El panel usa estos eventos solo como aviso para volver a consultar las vistas.

const OBJ_A = "bbbbbbbb-0000-0000-0000-0000000009b1"; // X, guardia_x asignado
const OBJ_B = "bbbbbbbb-0000-0000-0000-0000000009b2"; // X, sin asignar
const OBJ_Y = "bbbbbbbb-0000-0000-0000-0000000009b3"; // Y
const PLAN_A = "cccccccc-0000-0000-0000-0000000009b1";
const PUNTO_A = "dddddddd-0000-0000-0000-0000000009b1";
const TIPO_X = "eeeeeeee-0000-0000-0000-0000000009b1";
const TIPO_Y = "eeeeeeee-0000-0000-0000-0000000009b2";
const EJ_A = "f0000000-0000-0000-0000-0000000009b1";
const OBJETIVOS = [OBJ_A, OBJ_B, OBJ_Y];
const lista = (ids: string[]) => ids.map((i) => `'${i}'`).join(",");

const servicio = clienteServicio();
const abiertos: { cliente: SupabaseClient; canal: RealtimeChannel }[] = [];

function limpiar() {
  sqlAdmin(`
    delete from public.novedad where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.escaneo where qr_token_leido like '%rt-%';
    delete from public.ronda_ejecucion where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.fichaje where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.plan_ronda_punto where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.plan_ronda where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.punto_control where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.asignacion_objetivo where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.tipo_novedad where id in ('${TIPO_X}','${TIPO_Y}');
    delete from public.objetivo where id in (${lista(OBJETIVOS)});
  `);
}

type Evento = { tabla: string; tipo: string; fila: Record<string, unknown> };

/** Se suscribe como `quien` a los cambios de las tablas del panel y espera estar conectado. */
async function escuchar(quien: ClaveUsuario) {
  const cliente = await clientePorUsuario(quien);
  const {
    data: { session },
  } = await cliente.auth.getSession();
  await cliente.realtime.setAuth(session!.access_token);
  const eventos: Evento[] = [];
  let canal = cliente.channel(`panel-${quien}-${randomUUID()}`);
  for (const tabla of ["novedad", "escaneo", "fichaje", "ronda_ejecucion"]) {
    canal = canal.on(
      "postgres_changes",
      { event: "*", schema: "public", table: tabla },
      (p) =>
        eventos.push({
          tabla,
          tipo: p.eventType,
          fila: p.new as Record<string, unknown>,
        }),
    );
  }
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(
      () => reject(new Error("realtime: sin SUBSCRIBED")),
      15_000,
    );
    canal.subscribe((estado, error) => {
      if (estado === "SUBSCRIBED") {
        clearTimeout(t);
        resolve();
      }
      if (estado === "CHANNEL_ERROR" || estado === "TIMED_OUT") {
        clearTimeout(t);
        reject(error ?? new Error(`realtime: ${estado}`));
      }
    });
  });
  abiertos.push({ cliente, canal });
  // Tras SUBSCRIBED el replication slot del servidor puede tardar un instante (arranque en frio).
  await new Promise((r) => setTimeout(r, 1_200));
  return eventos;
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
const recibido = (eventos: Evento[], id: string) =>
  eventos.some((e) => e.fila?.id === id);

async function espera(eventos: Evento[], id: string, ms = 8_000) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) {
    if (recibido(eventos, id)) return true;
    await esperar(150);
  }
  return false;
}

const novedad = (
  id: string,
  objetivo: string,
  tipo: string,
  empresa: string,
  guardia: string,
) => ({
  id,
  empresa_id: empresa,
  objetivo_id: objetivo,
  guardia_id: guardia,
  tipo_novedad_id: tipo,
  gravedad: "critica",
  texto: "Evento en vivo",
  punto_control_id: null,
  ronda_ejecucion_id: null,
  corrige_a: null,
  adjuntos_declarados: 0,
  dispositivo_en: new Date().toISOString(),
  lat: null,
  lng: null,
  precision_m: null,
  registrado_por: guardia,
});

beforeAll(async () => {
  limpiar();
  await servicio.from("objetivo").insert([
    { id: OBJ_A, empresa_id: EMPRESA_X, nombre: "RT A" },
    { id: OBJ_B, empresa_id: EMPRESA_X, nombre: "RT B" },
    { id: OBJ_Y, empresa_id: EMPRESA_Y, nombre: "RT Y" },
  ]);
  await servicio.from("asignacion_objetivo").insert([
    {
      guardia_id: USUARIOS.guardia_x.id,
      objetivo_id: OBJ_A,
      empresa_id: EMPRESA_X,
    },
    {
      guardia_id: USUARIOS.guardia_y.id,
      objetivo_id: OBJ_Y,
      empresa_id: EMPRESA_Y,
    },
  ]);
  await servicio.from("tipo_novedad").insert([
    {
      id: TIPO_X,
      empresa_id: EMPRESA_X,
      nombre: "RT Aviso",
      gravedad: "critica",
    },
    {
      id: TIPO_Y,
      empresa_id: EMPRESA_Y,
      nombre: "RT Aviso Y",
      gravedad: "critica",
    },
  ]);
  await servicio.from("punto_control").insert({
    id: PUNTO_A,
    empresa_id: EMPRESA_X,
    objetivo_id: OBJ_A,
    nombre: "RT Punto",
    lat: 0,
    lng: 0,
    radio_m: 30,
    orden_sugerido: 1,
    qr_token: "tok-rt-punto",
  });
  await servicio.from("plan_ronda").insert({
    id: PLAN_A,
    empresa_id: EMPRESA_X,
    objetivo_id: OBJ_A,
    nombre: "RT Plan",
    orden_obligatorio: false,
    frecuencia: "horarios_fijos",
    horarios: ["08:00"],
    ventana_min: 10,
    tolerancia_min: 5,
  });
  await servicio.from("plan_ronda_punto").insert({
    plan_ronda_id: PLAN_A,
    punto_control_id: PUNTO_A,
    objetivo_id: OBJ_A,
    empresa_id: EMPRESA_X,
    orden: 1,
  });
  sqlAdmin(
    `insert into public.ronda_ejecucion (id, empresa_id, plan_ronda_id, objetivo_id, programada_inicio, ventana_fin, snapshot, estado)
     values ('${EJ_A}','${EMPRESA_X}','${PLAN_A}','${OBJ_A}', now(), now() + interval '1 hour',
       jsonb_build_object('nombre','RT Plan','orden_obligatorio',false,'puntos',jsonb_build_array(jsonb_build_object('punto_control_id','${PUNTO_A}','nombre','P','orden',1))), 'pendiente');`,
  );
});

afterEach(async () => {
  while (abiertos.length) {
    const { cliente, canal } = abiertos.pop()!;
    await cliente.removeChannel(canal);
    await cliente.auth.signOut();
  }
});

afterAll(() => limpiar());

describe("Realtime respeta la RLS (R7.2, R1.3)", () => {
  it("el supervisor de X recibe una novedad de su empresa; el de Y no", async () => {
    const x = await escuchar("supervisor_x");
    const y = await escuchar("supervisor_y");
    const id = randomUUID();
    const r = await servicio
      .from("novedad")
      .insert(novedad(id, OBJ_A, TIPO_X, EMPRESA_X, USUARIOS.guardia_x.id));
    expect(r.error).toBeNull();
    expect(await espera(x, id)).toBe(true);
    await esperar(2_500);
    expect(recibido(y, id)).toBe(false);
  });

  it("el supervisor de Y recibe lo suyo y el de X no lo ve (cruce inverso)", async () => {
    const x = await escuchar("supervisor_x");
    const y = await escuchar("supervisor_y");
    const id = randomUUID();
    await servicio
      .from("novedad")
      .insert(novedad(id, OBJ_Y, TIPO_Y, EMPRESA_Y, USUARIOS.guardia_y.id));
    expect(await espera(y, id)).toBe(true);
    await esperar(2_500);
    expect(recibido(x, id)).toBe(false);
  });

  it("un guardia solo recibe novedades de los objetivos que tiene asignados", async () => {
    const guardia = await escuchar("guardia_x");
    const supervisor = await escuchar("supervisor_x");
    const enA = randomUUID();
    const enB = randomUUID();
    await servicio
      .from("novedad")
      .insert([
        novedad(enA, OBJ_A, TIPO_X, EMPRESA_X, USUARIOS.guardia_x.id),
        novedad(enB, OBJ_B, TIPO_X, EMPRESA_X, USUARIOS.guardia_x.id),
      ]);
    expect(await espera(supervisor, enA)).toBe(true);
    expect(await espera(supervisor, enB)).toBe(true);
    expect(await espera(guardia, enA)).toBe(true);
    await esperar(2_000);
    expect(recibido(guardia, enB)).toBe(false);
  });

  it("los fichajes y escaneos de X llegan al supervisor de X y no al de Y", async () => {
    const x = await escuchar("supervisor_x");
    const y = await escuchar("supervisor_y");
    const fichajeId = randomUUID();
    const escaneoId = randomUUID();
    const f = await servicio.from("fichaje").insert({
      id: fichajeId,
      empresa_id: EMPRESA_X,
      guardia_id: USUARIOS.guardia_x.id,
      objetivo_id: OBJ_A,
      tipo: "ingreso",
      dispositivo_en: new Date().toISOString(),
      lat: 0,
      lng: 0,
      precision_m: 5,
      registrado_por: USUARIOS.guardia_x.id,
    });
    expect(f.error).toBeNull();
    const e = await servicio.from("escaneo").insert({
      id: escaneoId,
      empresa_id: EMPRESA_X,
      ronda_ejecucion_id: null,
      punto_control_id: null,
      qr_token_leido: "tok-rt-desconocido",
      guardia_id: USUARIOS.guardia_x.id,
      dispositivo_en: new Date().toISOString(),
      lat: 0,
      lng: 0,
      precision_m: 5,
      valido: false,
      motivos: ["token_desconocido"],
    });
    expect(e.error).toBeNull();
    expect(await espera(x, fichajeId)).toBe(true);
    expect(await espera(x, escaneoId)).toBe(true);
    await esperar(2_000);
    expect(recibido(y, fichajeId)).toBe(false);
    expect(recibido(y, escaneoId)).toBe(false);
  });

  it("el cambio de estado de una ronda llega al supervisor de X y no al de Y", async () => {
    const x = await escuchar("supervisor_x");
    const y = await escuchar("supervisor_y");
    sqlAdmin(
      `update public.ronda_ejecucion set estado = 'en_curso' where id = '${EJ_A}';`,
    );
    expect(await espera(x, EJ_A)).toBe(true);
    await esperar(2_000);
    expect(recibido(y, EJ_A)).toBe(false);
  });
});
