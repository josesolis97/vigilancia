import { randomUUID } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { rondasDeHoy } from "@/features/dashboard/application/consultas";
import { cargarDatosReporte } from "@/features/reportes/application/consulta-reporte";
import { armarReporte } from "@/features/reportes/domain/reporte";
import { diaLocal, limitesUtc } from "@/shared/tiempo/rango";

import {
  clientePorUsuario,
  clienteServicio,
  EMPRESA_X,
  EMPRESA_Y,
  sqlAdmin,
  sqlConsulta,
  USUARIOS,
} from "./helpers";

// Slice 10 (10.3, 10.4): la consulta del reporte corre con la sesion del usuario (RLS) y su
// agregacion coincide con lo que hay en la base. Fecha fija en el pasado (15/09/2026 AR) para
// que el resultado no dependa de la hora de ejecucion; el escenario "sincronizada tarde" usa
// las RPC reales y el dia de hoy.

const D = "2026-09-15";
const TZ = "America/Argentina/Buenos_Aires";
const AHORA = new Date();

const OBJ = "bbbbbbbb-0000-0000-0000-0000000010a1"; // X, con datos
const OBJ_VACIO = "bbbbbbbb-0000-0000-0000-0000000010a2"; // X, sin datos
const OBJ_Y = "bbbbbbbb-0000-0000-0000-0000000010a3"; // Y
const OBJ_MUCHOS = "bbbbbbbb-0000-0000-0000-0000000010a4"; // X, > 1000 escaneos
const OBJ_TARDE = "bbbbbbbb-0000-0000-0000-0000000010a5"; // X, escenario RPC real
const OBJETIVOS = [OBJ, OBJ_VACIO, OBJ_Y, OBJ_MUCHOS, OBJ_TARDE];

const PLAN = "cccccccc-0000-0000-0000-0000000010b1";
const PLAN_Y = "cccccccc-0000-0000-0000-0000000010b2";
const PLAN_TARDE = "cccccccc-0000-0000-0000-0000000010b3";
const P = [1, 2, 3, 4].map((n) => `dddddddd-0000-0000-0000-0000000010c${n}`);
const P_MUCHOS = "dddddddd-0000-0000-0000-0000000010c5";
const P_Y = "dddddddd-0000-0000-0000-0000000010c6";
const PT = [1, 2, 3].map((n) => `dddddddd-0000-0000-0000-0000000010d${n}`);
const TOKEN_TARDE = ["tok-r10-t1", "tok-r10-t2", "tok-r10-t3"];
const TIPO_ALTA = "eeeeeeee-0000-0000-0000-0000000010e1";
const TIPO_INFO = "eeeeeeee-0000-0000-0000-0000000010e2";
const R = [1, 2, 3, 4, 5, 6, 7].map(
  (n) => `f0000000-0000-0000-0000-0000000010f${n}`,
);
const N = Array.from(
  { length: 12 },
  (_, i) =>
    `a1000000-0000-0000-0000-00000010a${String(i + 1).padStart(3, "0")}`,
);
const PLAN_MUCHOS = "cccccccc-0000-0000-0000-0000000010b4";
const F_ANA_INGRESO = "9f000000-0000-0000-0000-0000000010a1";

const lista = (ids: string[]) => ids.map((i) => `'${i}'`).join(",");
const servicio = clienteServicio();
const extras: string[] = [];
let supervisorX: SupabaseClient;
let supervisorY: SupabaseClient;
let adminY: SupabaseClient;
let guardiaX: SupabaseClient;
let ana: string;
let beto: string;

async function crearGuardia(nombre: string) {
  const { data, error } = await servicio.auth.admin.createUser({
    email: `rpt.${randomUUID()}@test.local`,
    password: "password123",
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(error?.message);
  extras.push(data.user.id);
  const r = await servicio.from("perfil").insert({
    id: data.user.id,
    empresa_id: EMPRESA_X,
    rol: "guardia",
    nombre,
  });
  if (r.error) throw new Error(r.error.message);
  return data.user.id;
}

function limpiar() {
  sqlAdmin(`
    delete from public.novedad_adjunto where novedad_id in (select id from public.novedad where objetivo_id in (${lista(OBJETIVOS)}));
    update public.novedad set corrige_a = null where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.novedad where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.escaneo where qr_token_leido like '%r10-%';
    delete from public.ronda_ejecucion where objetivo_id in (${lista(OBJETIVOS)});
    update public.fichaje set corrige_a = null, motivo_correccion = null where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.fichaje where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.plan_ronda_punto where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.plan_ronda where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.punto_control where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.asignacion_objetivo where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.tipo_novedad where id in ('${TIPO_ALTA}','${TIPO_INFO}');
    delete from public.objetivo where id in (${lista(OBJETIVOS)});
    delete from public.empresa_marca where empresa_id = '${EMPRESA_Y}';
  `);
}

const fichaje = (
  id: string,
  guardia: string,
  tipo: "ingreso" | "egreso",
  instante: string,
  extra: Record<string, unknown> = {},
) => ({
  id,
  empresa_id: EMPRESA_X,
  guardia_id: guardia,
  objetivo_id: OBJ,
  tipo,
  dispositivo_en: instante,
  servidor_en: instante,
  lat: -34.6,
  lng: -58.4,
  precision_m: 8,
  fuera_de_zona: false,
  precision_baja: false,
  corrige_a: null,
  registrado_por: guardia,
  ...extra,
});

const novedad = (
  id: string,
  guardia: string,
  tipo: string,
  gravedad: string,
  texto: string,
  instante: string,
  extra: Record<string, unknown> = {},
) => ({
  id,
  empresa_id: EMPRESA_X,
  objetivo_id: OBJ,
  guardia_id: guardia,
  tipo_novedad_id: tipo,
  gravedad,
  texto,
  punto_control_id: null,
  ronda_ejecucion_id: null,
  corrige_a: null,
  adjuntos_declarados: 0,
  dispositivo_en: instante,
  servidor_en: instante,
  lat: null,
  lng: null,
  precision_m: null,
  registrado_por: guardia,
  ...extra,
});

const escaneo = (
  ronda: string | null,
  punto: string | null,
  guardia: string,
  instante: string,
  extra: Record<string, unknown> = {},
) => ({
  id: randomUUID(),
  empresa_id: EMPRESA_X,
  ronda_ejecucion_id: ronda,
  punto_control_id: punto,
  qr_token_leido: "tok-r10-x",
  guardia_id: guardia,
  dispositivo_en: instante,
  servidor_en: instante,
  lat: -34.6,
  lng: -58.4,
  precision_m: 9,
  distancia_m: 4,
  valido: true,
  motivos: [] as string[],
  reloj_sospechoso: false,
  ...extra,
});

function ejecucion(
  id: string,
  inicio: string,
  fin: string,
  estado: string,
  tarde = false,
) {
  const puntos = P.map(
    (p, i) =>
      `jsonb_build_object('punto_control_id','${p}','nombre','Punto ${i + 1}','orden',${i + 1})`,
  ).join(",");
  return `insert into public.ronda_ejecucion (id, empresa_id, plan_ronda_id, objetivo_id, programada_inicio, ventana_fin, snapshot, estado, sincronizada_tarde)
    values ('${id}','${EMPRESA_X}','${PLAN}','${OBJ}','${inicio}','${fin}',
      jsonb_build_object('nombre','Ronda R10','orden_obligatorio',false,'puntos',jsonb_build_array(${puntos})),
      '${estado}', ${tarde});`;
}

// Condicion SQL de "dia local D" (independiente de limitesUtc: usa la base de zonas de Postgres).
const enRangoSql = (col: string) =>
  `${col} >= ('${D}'::timestamp at time zone '${TZ}') and ${col} < (('${D}'::date + 1)::timestamp at time zone '${TZ}')`;

const filasSql = (sql: string) =>
  sqlConsulta(sql)
    .split("\n")
    .filter(Boolean)
    .map((l) => l.split("|"));

beforeAll(async () => {
  limpiar();
  supervisorX = await clientePorUsuario("supervisor_x");
  supervisorY = await clientePorUsuario("supervisor_y");
  adminY = await clientePorUsuario("admin_y");
  guardiaX = await clientePorUsuario("guardia_x");
  ana = await crearGuardia("Rpt Ana");
  beto = await crearGuardia("Rpt Beto");

  const objetivo = (id: string, empresa_id: string, nombre: string) => ({
    id,
    empresa_id,
    nombre,
    direccion: null,
    activo: true,
  });
  let r: { error: { message: string } | null } = await servicio
    .from("objetivo")
    .insert([
      { ...objetivo(OBJ, EMPRESA_X, "R10 Planta"), direccion: "Ruta 9 km 12" },
      objetivo(OBJ_VACIO, EMPRESA_X, "R10 Vacio"),
      objetivo(OBJ_Y, EMPRESA_Y, "R10 Sucursal Y"),
      objetivo(OBJ_MUCHOS, EMPRESA_X, "R10 Muchos"),
      objetivo(OBJ_TARDE, EMPRESA_X, "R10 Tarde"),
    ]);
  expect(r.error).toBeNull();
  r = await servicio.from("asignacion_objetivo").insert([
    {
      guardia_id: USUARIOS.guardia_x.id,
      objetivo_id: OBJ_TARDE,
      empresa_id: EMPRESA_X,
    },
  ]);
  expect(r.error).toBeNull();

  const punto = (id: string, obj: string, emp: string, n: string) => ({
    id,
    empresa_id: emp,
    objetivo_id: obj,
    nombre: `Punto ${n}`,
    lat: 0,
    lng: 0,
    radio_m: 30,
    orden_sugerido: 1,
    qr_token: `tok-r10-${n}`,
  });
  r = await servicio.from("punto_control").insert([
    ...P.map((id, i) => punto(id, OBJ, EMPRESA_X, `a${i + 1}`)),
    punto(P_MUCHOS, OBJ_MUCHOS, EMPRESA_X, "m1"),
    punto(P_Y, OBJ_Y, EMPRESA_Y, "y1"),
    ...PT.map((id, i) => ({
      ...punto(id, OBJ_TARDE, EMPRESA_X, `t${i + 1}`),
      qr_token: TOKEN_TARDE[i],
    })),
  ]);
  expect(r.error).toBeNull();

  const plan = (id: string, obj: string, emp: string) => ({
    id,
    empresa_id: emp,
    objetivo_id: obj,
    nombre: "Ronda R10",
    orden_obligatorio: false,
    frecuencia: "horarios_fijos",
    horarios: ["08:00"],
    ventana_min: 30,
    tolerancia_min: 5,
  });
  r = await servicio
    .from("plan_ronda")
    .insert([
      plan(PLAN, OBJ, EMPRESA_X),
      plan(PLAN_Y, OBJ_Y, EMPRESA_Y),
      plan(PLAN_TARDE, OBJ_TARDE, EMPRESA_X),
      plan(PLAN_MUCHOS, OBJ_MUCHOS, EMPRESA_X),
    ]);
  expect(r.error).toBeNull();
  r = await servicio.from("plan_ronda_punto").insert(
    PT.map((p, i) => ({
      plan_ronda_id: PLAN_TARDE,
      punto_control_id: p,
      objetivo_id: OBJ_TARDE,
      empresa_id: EMPRESA_X,
      orden: i + 1,
    })),
  );
  expect(r.error).toBeNull();

  r = await servicio.from("tipo_novedad").insert([
    {
      id: TIPO_ALTA,
      empresa_id: EMPRESA_X,
      nombre: "R10 Intrusion",
      gravedad: "alta",
      requiere_foto: false,
      activo: true,
    },
    {
      id: TIPO_INFO,
      empresa_id: EMPRESA_X,
      nombre: "R10 Aviso",
      gravedad: "info",
      requiere_foto: false,
      activo: true,
    },
  ]);
  expect(r.error).toBeNull();

  // Fichajes del dia local 15/09: ana 08:00-16:00 AR; beto entra 23:30 AR (02:30Z del 16/09)
  // y no sale; fichajes fuera del rango: 14/09 y 00:30 AR del 16/09.
  r = await servicio.from("fichaje").insert([
    fichaje(F_ANA_INGRESO, ana, "ingreso", "2026-09-15T11:00:00Z", {
      fuera_de_zona: true,
    }),
    fichaje(randomUUID(), ana, "egreso", "2026-09-15T19:00:00Z", {
      precision_baja: true,
    }),
    // Sincronizado a la manana siguiente: el dia lo define cuando ocurrio, no cuando llego.
    fichaje(randomUUID(), beto, "ingreso", "2026-09-16T02:30:00Z", {
      servidor_en: "2026-09-16T11:00:00Z",
    }),
    fichaje(randomUUID(), ana, "ingreso", "2026-09-14T11:00:00Z"),
    fichaje(randomUUID(), ana, "egreso", "2026-09-14T19:00:00Z"),
    fichaje(randomUUID(), beto, "egreso", "2026-09-16T03:30:00Z"),
    // Fichaje de OTRO objetivo del mismo dia: no debe aparecer en el reporte de OBJ.
    fichaje(randomUUID(), ana, "ingreso", "2026-09-15T12:00:00Z", {
      objetivo_id: OBJ_MUCHOS,
    }),
  ]);
  expect(r.error).toBeNull();
  // Correccion del supervisor: el ingreso de ana se corrige a las 07:30 AR.
  r = await servicio.from("fichaje").insert([
    fichaje(randomUUID(), ana, "ingreso", "2026-09-15T10:30:00Z", {
      corrige_a: F_ANA_INGRESO,
      motivo_correccion: "Correccion del supervisor (fixture)",
      fuera_de_zona: true, // corregir_fichaje copia las marcas del original
    }),
  ]);
  expect(r.error).toBeNull();

  // Rondas: R0 completa (tarde), R1 incompleta con un escaneo invalido, R2 vencida,
  // R3 en_curso a las 23:30 AR (cierra como incompleta); R4 a las 00:30 AR del 16 y
  // R5 del 14/09 quedan fuera del rango.
  sqlAdmin(
    [
      ejecucion(
        R[0],
        "2026-09-15T12:00:00Z",
        "2026-09-15T12:35:00Z",
        "completa",
        true,
      ),
      ejecucion(
        R[1],
        "2026-09-15T14:00:00Z",
        "2026-09-15T14:35:00Z",
        "incompleta",
      ),
      ejecucion(
        R[2],
        "2026-09-15T16:00:00Z",
        "2026-09-15T16:35:00Z",
        "vencida",
      ),
      ejecucion(
        R[3],
        "2026-09-16T02:30:00Z",
        "2026-09-16T03:05:00Z",
        "en_curso",
      ),
      ejecucion(
        R[4],
        "2026-09-16T03:30:00Z",
        "2026-09-16T04:05:00Z",
        "completa",
      ),
      ejecucion(
        R[5],
        "2026-09-14T20:00:00Z",
        "2026-09-14T20:35:00Z",
        "completa",
      ),
      // Justo a las 00:00 AR del 16: pertenece al dia siguiente (limite superior exclusivo).
      ejecucion(
        R[6],
        "2026-09-16T03:00:00Z",
        "2026-09-16T03:35:00Z",
        "completa",
      ),
    ].join("\n"),
  );
  const t = (iso: string) => iso;
  r = await servicio.from("escaneo").insert([
    ...[0, 1, 2, 3].map((i) =>
      escaneo(R[0], P[i], ana, t(`2026-09-15T12:0${i + 1}:00Z`)),
    ),
    escaneo(R[1], P[0], ana, "2026-09-15T14:01:00Z"),
    escaneo(R[1], P[1], ana, "2026-09-15T14:02:00Z"),
    escaneo(R[1], P[2], ana, "2026-09-15T14:03:00Z", {
      valido: false,
      motivos: ["fuera_de_radio"],
      distancia_m: 80,
    }),
    escaneo(R[3], P[0], beto, "2026-09-16T02:31:00Z"),
    escaneo(R[4], P[0], beto, "2026-09-16T03:31:00Z"),
    escaneo(R[5], P[0], ana, "2026-09-14T20:01:00Z"),
    // Sin ronda: uno en rango, uno fuera, y un token desconocido (sin punto ni objetivo).
    escaneo(null, P[0], ana, "2026-09-15T20:00:00Z", {
      valido: false,
      motivos: ["fuera_de_ventana"],
    }),
    escaneo(null, P[0], ana, "2026-09-16T03:10:00Z", {
      valido: false,
      motivos: ["fuera_de_ventana"],
    }),
    escaneo(null, null, ana, "2026-09-15T20:10:00Z", {
      valido: false,
      motivos: ["token_desconocido"],
      distancia_m: null,
    }),
  ]);
  expect(r.error).toBeNull();

  // Novedades: n0 en rango (23:30 AR) corregida por n1 al dia siguiente; n2 de la vispera
  // corregida por n3 dentro del rango; n4 con fotos; n5 fuera del rango; n6 sin relacion.
  r = await servicio
    .from("novedad")
    .insert([
      novedad(
        N[0],
        ana,
        TIPO_ALTA,
        "alta",
        "Porton abierto",
        "2026-09-16T02:30:00Z",
        { servidor_en: "2026-09-16T12:00:00Z" },
      ),
    ]);
  expect(r.error).toBeNull();
  r = await servicio.from("novedad").insert([
    novedad(
      N[1],
      ana,
      TIPO_INFO,
      "info",
      "Falsa alarma",
      "2026-09-16T15:00:00Z",
      {
        corrige_a: N[0],
      },
    ),
    novedad(
      N[2],
      beto,
      TIPO_ALTA,
      "alta",
      "Vidrio roto",
      "2026-09-14T18:00:00Z",
    ),
  ]);
  expect(r.error).toBeNull();
  r = await servicio.from("novedad").insert([
    novedad(
      N[3],
      beto,
      TIPO_INFO,
      "info",
      "Vidrio ya reparado",
      "2026-09-15T13:00:00Z",
      {
        corrige_a: N[2],
      },
    ),
    novedad(
      N[4],
      ana,
      TIPO_ALTA,
      "alta",
      "Persona sospechosa",
      "2026-09-15T15:00:00Z",
      {
        adjuntos_declarados: 3,
      },
    ),
    novedad(
      N[5],
      ana,
      TIPO_INFO,
      "info",
      "Fuera de rango",
      "2026-09-16T03:30:00Z",
    ),
    novedad(
      N[6],
      ana,
      TIPO_INFO,
      "info",
      "Ronda sin novedad",
      "2026-09-15T22:00:00Z",
    ),
    // Justo en los bordes del dia local: 00:00 AR del 15 (incluida) y del 16 (excluida).
    novedad(
      N[7],
      ana,
      TIPO_INFO,
      "info",
      "Borde inicio",
      "2026-09-15T03:00:00Z",
    ),
    novedad(N[8], ana, TIPO_INFO, "info", "Borde fin", "2026-09-16T03:00:00Z"),
    // Cadena de tres: solo la original cae en el rango.
    novedad(N[9], ana, TIPO_ALTA, "alta", "Cadena 1", "2026-09-15T14:00:00Z"),
    // Novedad de otro objetivo del mismo dia: no debe aparecer en el reporte de OBJ.
    novedad(
      N[11],
      ana,
      TIPO_INFO,
      "info",
      "Otro objetivo",
      "2026-09-15T14:30:00Z",
      {
        objetivo_id: OBJ_MUCHOS,
      },
    ),
  ]);
  expect(r.error).toBeNull();
  r = await servicio.from("novedad").insert([
    novedad(N[10], ana, TIPO_ALTA, "alta", "Cadena 2", "2026-09-16T10:00:00Z", {
      corrige_a: N[9],
    }),
  ]);
  expect(r.error).toBeNull();
  r = await servicio
    .from("novedad")
    .insert([
      novedad(
        randomUUID(),
        ana,
        TIPO_INFO,
        "info",
        "Cadena 3",
        "2026-09-17T10:00:00Z",
        { corrige_a: N[10] },
      ),
    ]);
  expect(r.error).toBeNull();
  r = await servicio.from("novedad_adjunto").insert(
    [1, 2].map(() => {
      const id = randomUUID();
      return {
        id,
        empresa_id: EMPRESA_X,
        novedad_id: N[4],
        storage_path: `${EMPRESA_X}/${N[4]}/${id}.jpg`,
        mime: "image/jpeg",
        bytes: 1000,
      };
    }),
  );
  expect(r.error).toBeNull();

  // Volumen: 1005 escaneos sin ronda (mas que max_rows) y 130 rondas con un escaneo cada una
  // (mas que un lote de ids) en OBJ_MUCHOS, todo el dia D.
  r = await servicio
    .from("escaneo")
    .insert(
      Array.from({ length: 1005 }, (_, i) =>
        escaneo(
          null,
          P_MUCHOS,
          ana,
          new Date(Date.parse("2026-09-15T13:00:00Z") + i * 1000).toISOString(),
          { valido: false, motivos: ["fuera_de_ventana"] },
        ),
      ),
    );
  expect(r.error).toBeNull();
  sqlAdmin(`
    insert into public.ronda_ejecucion (id, empresa_id, plan_ronda_id, objetivo_id, programada_inicio, ventana_fin, snapshot, estado)
    select gen_random_uuid(), '${EMPRESA_X}', '${PLAN_MUCHOS}', '${OBJ_MUCHOS}',
           '2026-09-15T10:00:00Z'::timestamptz + g * interval '1 minute',
           '2026-09-15T10:00:00Z'::timestamptz + g * interval '1 minute' + interval '30 seconds',
           jsonb_build_object('nombre','Ronda Mucha','orden_obligatorio',false,
             'puntos',jsonb_build_array(jsonb_build_object('punto_control_id','${P_MUCHOS}','nombre','Punto m1','orden',1))),
           'completa'
      from generate_series(0, 129) g;
    insert into public.escaneo (id, empresa_id, ronda_ejecucion_id, punto_control_id, qr_token_leido, guardia_id,
                                dispositivo_en, servidor_en, lat, lng, precision_m, distancia_m, valido, motivos, reloj_sospechoso)
    select gen_random_uuid(), '${EMPRESA_X}', e.id, '${P_MUCHOS}', 'tok-r10-m1', '${ana}',
           e.programada_inicio + interval '5 seconds', e.programada_inicio + interval '5 seconds',
           -34.6, -58.4, 9, 4, true, '{}', false
      from public.ronda_ejecucion e where e.objetivo_id = '${OBJ_MUCHOS}';
  `);
}, 120_000);

afterAll(async () => {
  limpiar();
  while (extras.length) {
    const id = extras.pop()!;
    sqlAdmin(`delete from public.perfil where id = '${id}';`);
    await servicio.auth.admin.deleteUser(id);
  }
});

const pedir = (
  cliente: SupabaseClient,
  objetivoId: string,
  desde = D,
  hasta = D,
) => cargarDatosReporte(cliente, { objetivoId, desde, hasta });

describe("cargarDatosReporte con la sesion del usuario (R8.5)", () => {
  it("supervisor de la empresa obtiene el objetivo, la empresa y el rango", async () => {
    const d = await pedir(supervisorX, OBJ);
    expect(d).not.toBeNull();
    expect(d!.objetivo).toEqual({
      id: OBJ,
      nombre: "R10 Planta",
      direccion: "Ruta 9 km 12",
    });
    expect(d!.empresa.tz).toBe(TZ);
    expect(d!.empresa.nombre).toBeTruthy();
    expect(d!.desde).toBe(D);
    expect(d!.hasta).toBe(D);
    expect(d!.limites).toEqual(limitesUtc(D, D, TZ));
  });

  it("objetivo de OTRA empresa: nada (RLS), en ambos sentidos", async () => {
    expect(await pedir(supervisorX, OBJ_Y)).toBeNull();
    expect(await pedir(supervisorY, OBJ)).toBeNull();
  });

  it("un id mal formado es un error de la consulta, no un 'no encontrado'", async () => {
    await expect(pedir(supervisorX, "no-es-un-uuid")).rejects.toThrow();
  });

  it("el intervalo es [inicio, fin): incluye 00:00 AR del primer dia y excluye 00:00 AR del siguiente", async () => {
    const d = (await pedir(supervisorX, OBJ))!;
    const ids = d.novedades.map((n) => n.id);
    expect(ids).toContain(N[6]);
    expect(d.novedades.map((n) => n.texto)).toContain("Borde inicio");
    expect(d.novedades.map((n) => n.texto)).not.toContain("Borde fin");
    expect(d.rondas.map((r) => r.id)).not.toContain(R[6]);
  });

  it("la zona horaria sale de la empresa del usuario", async () => {
    sqlAdmin(
      `update public.empresa set tz = 'Asia/Kolkata' where id = '${EMPRESA_Y}';`,
    );
    try {
      const d = (await pedir(supervisorY, OBJ_Y))!;
      expect(d.empresa.tz).toBe("Asia/Kolkata");
      expect(d.limites).toEqual(limitesUtc(D, D, "Asia/Kolkata"));
    } finally {
      sqlAdmin(
        `update public.empresa set tz = '${TZ}' where id = '${EMPRESA_Y}';`,
      );
    }
  });

  it("objetivo inexistente: nada", async () => {
    expect(await pedir(supervisorX, randomUUID())).toBeNull();
  });

  it("el guardia no obtiene datos de un objetivo no asignado (RLS)", async () => {
    expect(await pedir(guardiaX, OBJ)).toBeNull();
  });

  it("no expone coordenadas ni datos personales", async () => {
    const d = await pedir(supervisorX, OBJ);
    const json = JSON.stringify(d).toLowerCase();
    for (const clave of [
      '"lat"',
      '"lng"',
      "dni",
      "telefono",
      "legajo",
      "email",
    ]) {
      expect(json).not.toContain(clave);
    }
  });
});

describe("el reporte coincide con la base (R8.2)", () => {
  it("fichajes: los del dia local, incluido 23:30 AR (02:30Z del dia siguiente)", async () => {
    const d = (await pedir(supervisorX, OBJ))!;
    const enBase = filasSql(
      `select count(*) from public.fichaje where objetivo_id = '${OBJ}' and ${enRangoSql("dispositivo_en")};`,
    );
    expect(d.fichajes).toHaveLength(Number(enBase[0][0]));
    // ingreso de ana (original), su correccion, su egreso y el ingreso de beto.
    expect(d.fichajes).toHaveLength(4);
    const m = armarReporte(d, AHORA);
    expect(m.fichajes.turnos.map((t) => [t.guardia, t.duracionMin])).toEqual([
      ["Rpt Ana", 510],
      ["Rpt Beto", null],
    ]);
    const ana1 = m.fichajes.turnos[0];
    expect(ana1).toMatchObject({ fueraDeZona: true, precisionBaja: true });
    // La correccion (07:30 AR) reemplaza al ingreso original (08:00 AR) y deja constancia.
    expect(ana1.ingreso).toBe("2026-09-15T10:30:00+00:00");
    expect(ana1.correcciones).toEqual([
      {
        evento: "ingreso",
        original: { tipo: "ingreso", instante: "2026-09-15T11:00:00+00:00" },
      },
    ]);
    // Beto entro a las 23:30 AR del 15 y no tiene egreso dentro del rango.
    expect(m.fichajes.turnos[1].ingreso).toBe("2026-09-16T02:30:00+00:00");
  });

  it("rondas: total y conteo por estado igual al de la base", async () => {
    const m = armarReporte((await pedir(supervisorX, OBJ))!, AHORA);
    const enBase = filasSql(
      `select estado, count(*) from public.ronda_ejecucion where objetivo_id = '${OBJ}' and ${enRangoSql("programada_inicio")} group by estado order by estado;`,
    );
    const total = enBase.reduce((s, [, n]) => s + Number(n), 0);
    expect(m.rondas.total).toBe(total);
    expect(total).toBe(4);
    // Estado guardado -> efectivo: la en_curso con ventana cerrada es incompleta.
    expect(m.rondas.porEstado).toEqual({
      completa: 1,
      incompleta: 2,
      vencida: 1,
      pendiente: 0,
      en_curso: 0,
    });
    expect(m.rondas.cumplimientoPct).toBe(25);
  });

  it("rondas: puntos escaneados / total por ronda y escaneos validos/invalidos como en la base", async () => {
    const m = armarReporte((await pedir(supervisorX, OBJ))!, AHORA);
    const porRonda = new Map(m.rondas.detalle.map((r) => [r.id, r]));
    expect(porRonda.get(R[0])).toMatchObject({
      estado: "completa",
      puntosOk: 4,
      puntosTotal: 4,
      sincronizadaTarde: true,
    });
    expect(porRonda.get(R[1])).toMatchObject({
      estado: "incompleta",
      puntosOk: 2,
      puntosTotal: 4,
    });
    expect(porRonda.get(R[2])).toMatchObject({
      estado: "vencida",
      puntosOk: 0,
    });
    expect(porRonda.get(R[3])).toMatchObject({
      estado: "incompleta",
      puntosOk: 1,
    });
    expect(porRonda.get(R[4])).toBeUndefined();
    expect(porRonda.get(R[5])).toBeUndefined();

    const invalidos = porRonda.get(R[1])!.escaneos.filter((e) => !e.valido);
    expect(invalidos).toHaveLength(1);
    expect(invalidos[0]).toMatchObject({
      motivos: ["Fuera del radio del punto"],
      distanciaM: 80,
      punto: "Punto 3",
    });

    const [validos] = filasSql(
      `select count(*) from public.escaneo s join public.ronda_ejecucion e on e.id = s.ronda_ejecucion_id
        where e.objetivo_id = '${OBJ}' and ${enRangoSql("e.programada_inicio")} and s.valido;`,
    );
    const [invalidosBase] = filasSql(
      `select count(*) from public.escaneo s join public.ronda_ejecucion e on e.id = s.ronda_ejecucion_id
        where e.objetivo_id = '${OBJ}' and ${enRangoSql("e.programada_inicio")} and not s.valido;`,
    );
    const todos = m.rondas.detalle.flatMap((r) => r.escaneos);
    expect(todos.filter((e) => e.valido)).toHaveLength(Number(validos[0]));
    expect(todos.filter((e) => !e.valido)).toHaveLength(
      Number(invalidosBase[0]),
    );
  });

  it("escaneos fuera de ronda del objetivo, en el rango; el token desconocido no se atribuye", async () => {
    const m = armarReporte((await pedir(supervisorX, OBJ))!, AHORA);
    expect(m.rondas.escaneosFueraDeRonda).toHaveLength(1);
    expect(m.rondas.escaneosFueraDeRonda[0]).toMatchObject({
      punto: "Punto a1",
      motivos: ["Fuera de la ventana horaria"],
    });
  });

  it("novedades: total y por gravedad como en la base; el libro respeta el dia local", async () => {
    const m = armarReporte((await pedir(supervisorX, OBJ))!, AHORA);
    const enBase = filasSql(
      `select gravedad, count(*) from public.novedad where objetivo_id = '${OBJ}' and ${enRangoSql("dispositivo_en")} group by gravedad order by gravedad;`,
    );
    const base = Object.fromEntries(enBase.map(([g, n]) => [g, Number(n)]));
    expect(m.novedades.porGravedad).toMatchObject({
      alta: base.alta ?? 0,
      info: base.info ?? 0,
      media: base.media ?? 0,
      critica: base.critica ?? 0,
    });
    expect(m.novedades.total).toBe(
      enBase.reduce((s, [, n]) => s + Number(n), 0),
    );
    // n0 (23:30 AR), n3, n4, n6, borde de inicio (00:00 AR) y la primera de la cadena de tres;
    // el borde de fin (00:00 AR del 16) y la novedad de otro objetivo quedan fuera.
    expect(m.novedades.total).toBe(6);
    expect(m.novedades.correcciones).toBe(1);
  });

  it("novedad corregida: la original y su correccion (aunque sea de otro dia) en cadena", async () => {
    const m = armarReporte((await pedir(supervisorX, OBJ))!, AHORA);
    const cadenas = m.novedades.cadenas.map((c) =>
      c.miembros.map((x) => [x.texto, x.esCorreccion, x.fueraDeRango]),
    );
    expect(cadenas).toContainEqual([
      ["Porton abierto", false, false],
      ["Falsa alarma", true, true],
    ]);
    expect(cadenas).toContainEqual([
      ["Vidrio roto", false, true],
      ["Vidrio ya reparado", true, false],
    ]);
    // Cadena de tres: las correcciones posteriores (a 2 saltos) tambien se traen.
    expect(cadenas).toContainEqual([
      ["Cadena 1", false, false],
      ["Cadena 2", true, true],
      ["Cadena 3", true, true],
    ]);
    // Lo que solo esta fuera del rango (00:30 AR del 16, borde de fin) no aparece, ni lo de otro objetivo.
    const textos = cadenas.flat().map((x) => x[0]);
    expect(textos).not.toContain("Fuera de rango");
    expect(textos).not.toContain("Borde fin");
    expect(textos).toContain("Borde inicio");
    expect(textos).not.toContain("Otro objetivo");
  });

  it("novedades: fotos subidas y pendientes", async () => {
    const m = armarReporte((await pedir(supervisorX, OBJ))!, AHORA);
    const n4 = m.novedades.cadenas
      .flatMap((c) => c.miembros)
      .find((x) => x.texto === "Persona sospechosa")!;
    expect(n4).toMatchObject({ fotos: 2, fotosPendientes: 1 });
  });

  it("nombre de tipo y de guardia vienen de la base", async () => {
    const m = armarReporte((await pedir(supervisorX, OBJ))!, AHORA);
    const n = m.novedades.cadenas[0].miembros[0];
    expect(n.guardia).toMatch(/^Rpt /);
    expect(n.tipo).toMatch(/^R10 /);
  });

  it("rango de varios dias abarca todo lo anterior", async () => {
    const d = (await pedir(supervisorX, OBJ, "2026-09-14", "2026-09-16"))!;
    const m = armarReporte(d, AHORA);
    expect(m.rondas.total).toBe(7); // las 6 de antes + la de 00:00 AR del 16
    expect(m.fichajes.turnos).toHaveLength(3);
    expect(m.novedades.total).toBe(11);
  });

  it("rango sin actividad: sin actividad en todas las secciones (R8.4)", async () => {
    const m = armarReporte((await pedir(supervisorX, OBJ_VACIO))!, AHORA);
    expect(m.sinActividad).toBe(true);
    expect(m.fichajes.sinActividad).toBe(true);
    expect(m.rondas.sinActividad).toBe(true);
    expect(m.novedades.sinActividad).toBe(true);
    // Y el objetivo con datos, en un dia sin nada.
    const vacio = armarReporte(
      (await pedir(supervisorX, OBJ, "2026-01-01", "2026-01-01"))!,
      AHORA,
    );
    expect(vacio.sinActividad).toBe(true);
  });
});

describe("volumen: paginacion y lotes de ids", () => {
  it("trae los 1005 escaneos fuera de ronda (mas que max_rows de PostgREST), sin repetir", async () => {
    const m = armarReporte((await pedir(supervisorX, OBJ_MUCHOS))!, AHORA);
    expect(m.rondas.escaneosFueraDeRonda).toHaveLength(1005);
    expect(new Set(m.rondas.escaneosFueraDeRonda.map((e) => e.id)).size).toBe(
      1005,
    );
  }, 60_000);

  it("130 rondas (mas de un lote de ids): cada una con su escaneo", async () => {
    const m = armarReporte((await pedir(supervisorX, OBJ_MUCHOS))!, AHORA);
    expect(m.rondas.total).toBe(130);
    expect(
      m.rondas.detalle.every((r) => r.puntosOk === 1 && r.puntosTotal === 1),
    ).toBe(true);
    expect(m.rondas.detalle.flatMap((r) => r.escaneos)).toHaveLength(130);
  }, 60_000);
});

describe("marca de la empresa", () => {
  it("lee nombre visible y color primario de empresa_marca", async () => {
    const r = await servicio.from("empresa_marca").upsert({
      empresa_id: EMPRESA_Y,
      nombre_visible: "Marca Y SA",
      logo_path: null,
      color_primario: "#b91c1c",
      color_acento: null,
    });
    expect(r.error).toBeNull();
    const d = (await cargarDatosReporte(adminY, {
      objetivoId: OBJ_Y,
      desde: D,
      hasta: D,
    }))!;
    expect(d.marca).toEqual({
      nombreVisible: "Marca Y SA",
      colorPrimario: "#b91c1c",
    });
  });

  it("sin fila de marca: marca vacia (el dominio aplica el fallback)", async () => {
    sqlAdmin(
      `delete from public.empresa_marca where empresa_id = '${EMPRESA_Y}';`,
    );
    const d = (await pedir(supervisorY, OBJ_Y))!;
    expect(d.marca).toEqual({ nombreVisible: null, colorPrimario: null });
  });
});

describe("ronda completada por escaneos sincronizados tarde: N de N (dashboard y reporte)", () => {
  const hoy = diaLocal(new Date().toISOString(), TZ);

  async function escanear(token: string, ronda: string, dispositivoEn: Date) {
    const r = await guardiaX.rpc("registrar_escaneo", {
      p_id: randomUUID(),
      p_qr_token: token,
      p_ronda_ejecucion_id: ronda,
      p_lat: 0.00002,
      p_lng: 0,
      p_precision_m: 10,
      p_dispositivo_en: dispositivoEn.toISOString(),
    });
    expect(r.error).toBeNull();
    expect(r.data.valido).toBe(true);
  }

  const ambas = async (ronda: string) => {
    const panel = (
      await rondasDeHoy(supervisorX, { objetivoId: OBJ_TARDE })
    ).find((r) => r.id === ronda)!;
    const datos = (await cargarDatosReporte(supervisorX, {
      objetivoId: OBJ_TARDE,
      desde: hoy,
      hasta: hoy,
    }))!;
    const rep = armarReporte(datos, new Date()).rondas.detalle.find(
      (r) => r.id === ronda,
    )!;
    return { panel, rep };
  };

  it("el avance de la ronda coincide con el estado en la base y entre panel y reporte", async () => {
    const ing = await guardiaX.rpc("registrar_fichaje", {
      p_id: randomUUID(),
      p_objetivo_id: OBJ_TARDE,
      p_tipo: "ingreso",
      p_lat: 0,
      p_lng: 0,
      p_precision_m: 10,
      p_dispositivo_en: new Date().toISOString(),
    });
    expect(ing.error).toBeNull();

    // Inicio dentro del dia local de hoy y ya cerrada (ventana_fin en el pasado).
    const [[inicioIso]] = filasSql(
      `select to_char(greatest(now() - interval '30 minutes', date_trunc('day', now() at time zone '${TZ}') at time zone '${TZ}' + interval '1 minute') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');`,
    );
    const inicio = new Date(inicioIso);
    const ins = await servicio.rpc("insertar_ejecuciones", {
      p_plan_id: PLAN_TARDE,
      p_inicios: [inicio.toISOString()],
    });
    expect(ins.error).toBeNull();
    const ej = await servicio
      .from("ronda_ejecucion")
      .select("id")
      .eq("plan_ronda_id", PLAN_TARDE)
      .eq("programada_inicio", inicio.toISOString())
      .single();
    const ronda = ej.data!.id as string;
    sqlAdmin(
      `update public.ronda_ejecucion set ventana_fin = clock_timestamp() - interval '1 second' where id = '${ronda}';`,
    );
    expect((await servicio.rpc("cerrar_vencidas")).error).toBeNull();
    let { panel, rep } = await ambas(ronda);
    expect(panel).toMatchObject({
      estadoEfectivo: "vencida",
      puntosOk: 0,
      puntosTotal: 3,
    });
    expect(rep).toMatchObject({
      estado: "vencida",
      puntosOk: 0,
      puntosTotal: 3,
    });

    const esperado: [string, number][] = [
      ["incompleta", 1],
      ["incompleta", 2],
      ["completa", 3],
    ];
    for (const [i, [estado, ok]] of esperado.entries()) {
      await escanear(
        TOKEN_TARDE[i],
        ronda,
        new Date(inicio.getTime() + (i + 1) * 1000),
      );
      ({ panel, rep } = await ambas(ronda));
      expect(panel).toMatchObject({
        estado,
        estadoEfectivo: estado,
        puntosOk: ok,
        puntosTotal: 3,
        sincronizadaTarde: true,
      });
      expect(rep).toMatchObject({
        estado,
        puntosOk: ok,
        puntosTotal: 3,
        sincronizadaTarde: true,
      });
      const [[enBase]] = filasSql(
        `select count(distinct punto_control_id) from public.escaneo where ronda_ejecucion_id = '${ronda}' and valido;`,
      );
      expect(Number(enBase)).toBe(ok);
    }
    // completa <=> N de N
    expect(rep.estado === "completa").toBe(rep.puntosOk === rep.puntosTotal);
  }, 60_000);
});
