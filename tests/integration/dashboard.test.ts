import { randomUUID } from "node:crypto";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  escaneosInvalidosHoy,
  guardiasEnTurno,
  objetivosParaFiltro,
  LIMITE_ESCANEOS,
  LIMITE_NOVEDADES,
  novedadesRecientes,
  obtenerPanel,
  rondasDeHoy,
  tzDeEmpresa,
} from "@/features/dashboard/application/consultas";

import {
  API_ANON_KEY,
  API_URL,
  clientePorUsuario,
  clienteServicio,
  EMPRESA_X,
  EMPRESA_Y,
  sqlAdmin,
  sqlConsulta,
  USUARIOS,
} from "./helpers";

// Dashboard del supervisor (R7.1, R7.3): vistas security_invoker con aislamiento por empresa,
// guardias en turno, rondas del dia (estado efectivo), novedades recientes, escaneos invalidos
// del dia y estados vacios. Todo se acota a los objetivos de prueba para no depender del resto
// de los datos locales.

const OBJ_A = "bbbbbbbb-0000-0000-0000-0000000009e1"; // X
const OBJ_B = "bbbbbbbb-0000-0000-0000-0000000009e2"; // X
const OBJ_VACIO = "bbbbbbbb-0000-0000-0000-0000000009e3"; // X, sin datos
const OBJ_Y = "bbbbbbbb-0000-0000-0000-0000000009e4"; // Y
const OBJ_MUCHAS = "bbbbbbbb-0000-0000-0000-0000000009e9"; // X, mas filas que el limite
const PM1 = "dddddddd-0000-0000-0000-0000000009e9";
const OBJ_INACTIVO = "bbbbbbbb-0000-0000-0000-0000000009ea"; // X, dado de baja
const OBJ_ALAMO = "bbbbbbbb-0000-0000-0000-0000000009eb"; // X, nombre con tilde y minuscula
const OBJ_ZORRO = "bbbbbbbb-0000-0000-0000-0000000009ec"; // X, empieza con Z mayuscula
const PLAN_A1 = "cccccccc-0000-0000-0000-0000000009e1";
const PLAN_A2 = "cccccccc-0000-0000-0000-0000000009e2";
const PLAN_A3 = "cccccccc-0000-0000-0000-0000000009e3";
const PLAN_A4 = "cccccccc-0000-0000-0000-0000000009e4";
const PLAN_B = "cccccccc-0000-0000-0000-0000000009e5";
const PLAN_Y = "cccccccc-0000-0000-0000-0000000009e6";
const PA1 = "dddddddd-0000-0000-0000-0000000009e1";
const PA2 = "dddddddd-0000-0000-0000-0000000009e2";
const PB1 = "dddddddd-0000-0000-0000-0000000009e3";
const PY1 = "dddddddd-0000-0000-0000-0000000009e4";
const TIPO_X = "eeeeeeee-0000-0000-0000-0000000009e1";
const TIPO_CRIT_X = "eeeeeeee-0000-0000-0000-0000000009e2";
const TIPO_Y = "eeeeeeee-0000-0000-0000-0000000009e3";
const EJ_VENCIDA = "f0000000-0000-0000-0000-0000000009e1";
const EJ_INCOMPLETA = "f0000000-0000-0000-0000-0000000009e2";
const EJ_PENDIENTE = "f0000000-0000-0000-0000-0000000009e3";
const EJ_COMPLETA = "f0000000-0000-0000-0000-0000000009e4";
const EJ_AYER = "f0000000-0000-0000-0000-0000000009e5";
const EJ_B = "f0000000-0000-0000-0000-0000000009e6";
const EJ_Y = "f0000000-0000-0000-0000-0000000009e7";
const EJ_FUTURA = "f0000000-0000-0000-0000-0000000009e8";
const NOV_VIEJA = "a1000000-0000-0000-0000-0000000009e1";
const NOV_MEDIA = "a1000000-0000-0000-0000-0000000009e2";
const NOV_CRITICA = "a1000000-0000-0000-0000-0000000009e3";
const NOV_CORREGIDA = "a1000000-0000-0000-0000-0000000009e4";
const NOV_CORRECCION = "a1000000-0000-0000-0000-0000000009e5";
const NOV_B = "a1000000-0000-0000-0000-0000000009e6";
const NOV_Y = "a1000000-0000-0000-0000-0000000009e7";

const OBJETIVOS_X = [
  OBJ_A,
  OBJ_B,
  OBJ_VACIO,
  OBJ_MUCHAS,
  OBJ_INACTIVO,
  OBJ_ALAMO,
  OBJ_ZORRO,
];
const TODOS = [...OBJETIVOS_X, OBJ_Y];
const lista = (ids: string[]) => ids.map((i) => `'${i}'`).join(",");

const TZ = "America/Argentina/Buenos_Aires";
// Inicio del dia local de la empresa como timestamptz (expresion SQL).
const INICIO_DIA = `(date_trunc('day', now() at time zone '${TZ}') at time zone '${TZ}')`;

const servicio = clienteServicio();
const extras: string[] = [];
let supervisorX: SupabaseClient;
let adminX: SupabaseClient;
let supervisorY: SupabaseClient;
let guardiaX: SupabaseClient;
let guardia2: string;
let guardia3: string;

async function crearGuardia(nombre: string, empresa = EMPRESA_X) {
  const { data, error } = await servicio.auth.admin.createUser({
    email: `dash.${randomUUID()}@test.local`,
    password: "password123",
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(error?.message);
  extras.push(data.user.id);
  const r = await servicio
    .from("perfil")
    .insert({ id: data.user.id, empresa_id: empresa, rol: "guardia", nombre });
  if (r.error) throw new Error(r.error.message);
  return data.user.id;
}

function limpiar() {
  sqlAdmin(`
    delete from public.novedad where objetivo_id in (${lista(TODOS)});
    delete from public.escaneo where qr_token_leido like '%d9-%';
    delete from public.ronda_ejecucion where objetivo_id in (${lista(TODOS)});
    delete from public.fichaje where objetivo_id in (${lista(TODOS)});
    delete from public.plan_ronda_punto where objetivo_id in (${lista(TODOS)});
    delete from public.plan_ronda where objetivo_id in (${lista(TODOS)});
    delete from public.punto_control where objetivo_id in (${lista(TODOS)});
    delete from public.asignacion_objetivo where objetivo_id in (${lista(TODOS)});
    delete from public.tipo_novedad where id in ('${TIPO_X}','${TIPO_CRIT_X}','${TIPO_Y}');
    delete from public.objetivo where id in (${lista(TODOS)});
  `);
}

const fichaje = (
  guardia: string,
  objetivo: string,
  tipo: "ingreso" | "egreso",
  minutosAtras: number,
  extra: Record<string, unknown> = {},
  empresa = EMPRESA_X,
) => ({
  id: randomUUID(),
  empresa_id: empresa,
  guardia_id: guardia,
  objetivo_id: objetivo,
  tipo,
  dispositivo_en: new Date(Date.now() - minutosAtras * 60_000).toISOString(),
  servidor_en: new Date(Date.now() - minutosAtras * 60_000).toISOString(),
  lat: 0,
  lng: 0,
  precision_m: 5,
  fuera_de_zona: false,
  precision_baja: false,
  registrado_por: guardia,
  ...extra,
});

const novedad = (
  id: string,
  objetivo: string,
  tipo: string,
  gravedad: string,
  texto: string,
  minutosAtras: number,
  guardia: string,
  extra: Record<string, unknown> = {},
  empresa = EMPRESA_X,
) => ({
  id,
  empresa_id: empresa,
  objetivo_id: objetivo,
  guardia_id: guardia,
  tipo_novedad_id: tipo,
  gravedad,
  texto,
  punto_control_id: null,
  ronda_ejecucion_id: null,
  corrige_a: null,
  adjuntos_declarados: 0,
  dispositivo_en: new Date(Date.now() - minutosAtras * 60_000).toISOString(),
  servidor_en: new Date(Date.now() - minutosAtras * 60_000).toISOString(),
  lat: null,
  lng: null,
  precision_m: null,
  registrado_por: guardia,
  ...extra,
});

const escaneo = (
  guardia: string,
  extra: Record<string, unknown>,
  empresa = EMPRESA_X,
) => ({
  id: randomUUID(),
  empresa_id: empresa,
  ronda_ejecucion_id: null,
  punto_control_id: null,
  qr_token_leido: "tok-d9-x",
  guardia_id: guardia,
  dispositivo_en: new Date().toISOString(),
  servidor_en: new Date().toISOString(),
  lat: 0,
  lng: 0,
  precision_m: 5,
  distancia_m: null,
  valido: false,
  motivos: ["fuera_de_radio"],
  reloj_sospechoso: false,
  ...extra,
});

function ejecucionSql(
  id: string,
  plan: string,
  objetivo: string,
  empresa: string,
  nombrePlan: string,
  puntos: string[],
  inicio: string,
  fin: string,
  estado: string,
) {
  const snap = `jsonb_build_object('nombre','${nombrePlan}','orden_obligatorio',false,'puntos',jsonb_build_array(${puntos
    .map(
      (p, i) =>
        `jsonb_build_object('punto_control_id','${p}','nombre','P${i}','orden',${i + 1})`,
    )
    .join(",")}))`;
  return `insert into public.ronda_ejecucion (id, empresa_id, plan_ronda_id, objetivo_id, programada_inicio, ventana_fin, snapshot, estado)
    values ('${id}','${empresa}','${plan}','${objetivo}', ${inicio}, ${fin}, ${snap}, '${estado}');`;
}

beforeAll(async () => {
  limpiar();
  supervisorX = await clientePorUsuario("supervisor_x");
  adminX = await clientePorUsuario("admin_x");
  supervisorY = await clientePorUsuario("supervisor_y");
  guardiaX = await clientePorUsuario("guardia_x");
  guardia2 = await crearGuardia("Dash Guardia Dos");
  guardia3 = await crearGuardia("Dash Guardia Tres");

  // (todas las filas con las mismas claves: PostgREST pone NULL, no DEFAULT, a las que faltan)
  const objetivo = (
    id: string,
    empresa_id: string,
    nombre: string,
    activo = true,
  ) => ({
    id,
    empresa_id,
    nombre,
    activo,
  });
  const o = await servicio
    .from("objetivo")
    .insert([
      objetivo(OBJ_A, EMPRESA_X, "D9 Planta A"),
      objetivo(OBJ_B, EMPRESA_X, "D9 Planta B"),
      objetivo(OBJ_VACIO, EMPRESA_X, "D9 Vacio"),
      objetivo(OBJ_Y, EMPRESA_Y, "D9 Sucursal Y"),
      objetivo(OBJ_MUCHAS, EMPRESA_X, "D9 Muchas"),
      objetivo(OBJ_INACTIVO, EMPRESA_X, "D9 Inactivo", false),
      objetivo(OBJ_ALAMO, EMPRESA_X, "D9 álamo"),
      objetivo(OBJ_ZORRO, EMPRESA_X, "D9 Zorro"),
    ]);
  expect(o.error).toBeNull();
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
  const pt = (id: string, obj: string, emp: string) => ({
    id,
    empresa_id: emp,
    objetivo_id: obj,
    nombre: `D9 ${id.slice(-3)}`,
    lat: 0,
    lng: 0,
    radio_m: 30,
    orden_sugerido: 1,
    qr_token: `tok-d9-${id.slice(-3)}`,
  });
  await servicio
    .from("punto_control")
    .insert([
      pt(PA1, OBJ_A, EMPRESA_X),
      pt(PA2, OBJ_A, EMPRESA_X),
      pt(PB1, OBJ_B, EMPRESA_X),
      pt(PY1, OBJ_Y, EMPRESA_Y),
      pt(PM1, OBJ_MUCHAS, EMPRESA_X),
    ]);
  const plan = (id: string, obj: string, emp: string, nombre: string) => ({
    id,
    empresa_id: emp,
    objetivo_id: obj,
    nombre,
    orden_obligatorio: false,
    frecuencia: "horarios_fijos",
    horarios: ["08:00"],
    ventana_min: 10,
    tolerancia_min: 5,
  });
  await servicio
    .from("plan_ronda")
    .insert([
      plan(PLAN_A1, OBJ_A, EMPRESA_X, "Ronda A1"),
      plan(PLAN_A2, OBJ_A, EMPRESA_X, "Ronda A2"),
      plan(PLAN_A3, OBJ_A, EMPRESA_X, "Ronda A3"),
      plan(PLAN_A4, OBJ_A, EMPRESA_X, "Ronda A4"),
      plan(PLAN_B, OBJ_B, EMPRESA_X, "Ronda B"),
      plan(PLAN_Y, OBJ_Y, EMPRESA_Y, "Ronda Y"),
    ]);
  await servicio.from("plan_ronda_punto").insert([
    {
      plan_ronda_id: PLAN_A1,
      punto_control_id: PA1,
      objetivo_id: OBJ_A,
      empresa_id: EMPRESA_X,
      orden: 1,
    },
    {
      plan_ronda_id: PLAN_A1,
      punto_control_id: PA2,
      objetivo_id: OBJ_A,
      empresa_id: EMPRESA_X,
      orden: 2,
    },
    {
      plan_ronda_id: PLAN_A2,
      punto_control_id: PA1,
      objetivo_id: OBJ_A,
      empresa_id: EMPRESA_X,
      orden: 1,
    },
    {
      plan_ronda_id: PLAN_A2,
      punto_control_id: PA2,
      objetivo_id: OBJ_A,
      empresa_id: EMPRESA_X,
      orden: 2,
    },
    {
      plan_ronda_id: PLAN_A3,
      punto_control_id: PA1,
      objetivo_id: OBJ_A,
      empresa_id: EMPRESA_X,
      orden: 1,
    },
    {
      plan_ronda_id: PLAN_A3,
      punto_control_id: PA2,
      objetivo_id: OBJ_A,
      empresa_id: EMPRESA_X,
      orden: 2,
    },
    {
      plan_ronda_id: PLAN_A4,
      punto_control_id: PA1,
      objetivo_id: OBJ_A,
      empresa_id: EMPRESA_X,
      orden: 1,
    },
    {
      plan_ronda_id: PLAN_B,
      punto_control_id: PB1,
      objetivo_id: OBJ_B,
      empresa_id: EMPRESA_X,
      orden: 1,
    },
    {
      plan_ronda_id: PLAN_Y,
      punto_control_id: PY1,
      objetivo_id: OBJ_Y,
      empresa_id: EMPRESA_Y,
      orden: 1,
    },
  ]);

  // Ejecuciones del dia local (inicio = comienzo del dia + 1 min, siempre "hoy") y una de ayer.
  const hoyInicio = `${INICIO_DIA} + interval '1 minute'`;
  const cerrada = `${INICIO_DIA} + interval '2 minutes'`;
  sqlAdmin(
    [
      // pendiente que vencio y el cron aun no cerro -> estado efectivo vencida
      ejecucionSql(
        EJ_VENCIDA,
        PLAN_A1,
        OBJ_A,
        EMPRESA_X,
        "Ronda A1",
        [PA1, PA2],
        hoyInicio,
        cerrada,
        "pendiente",
      ),
      // en_curso con ventana vencida -> incompleta
      ejecucionSql(
        EJ_INCOMPLETA,
        PLAN_A2,
        OBJ_A,
        EMPRESA_X,
        "Ronda A2",
        [PA1, PA2],
        hoyInicio,
        cerrada,
        "en_curso",
      ),
      // pendiente dentro de la ventana
      ejecucionSql(
        EJ_PENDIENTE,
        PLAN_A3,
        OBJ_A,
        EMPRESA_X,
        "Ronda A3",
        [PA1, PA2],
        hoyInicio,
        "now() + interval '1 hour'",
        "pendiente",
      ),
      ejecucionSql(
        EJ_COMPLETA,
        PLAN_A4,
        OBJ_A,
        EMPRESA_X,
        "Ronda A4",
        [PA1],
        hoyInicio,
        cerrada,
        "completa",
      ),
      // 23:30 de ayer en hora local: NO es del dia
      ejecucionSql(
        EJ_AYER,
        PLAN_A1,
        OBJ_A,
        EMPRESA_X,
        "Ronda A1",
        [PA1, PA2],
        `${INICIO_DIA} - interval '30 minutes'`,
        `${INICIO_DIA} - interval '20 minutes'`,
        "vencida",
      ),
      // programada para mas tarde hoy (23:58 local): sigue siendo del dia y esta pendiente
      ejecucionSql(
        EJ_FUTURA,
        PLAN_A4,
        OBJ_A,
        EMPRESA_X,
        "Ronda A4",
        [PA1],
        `${INICIO_DIA} + interval '23 hours 58 minutes'`,
        `${INICIO_DIA} + interval '23 hours 59 minutes'`,
        "pendiente",
      ),
      ejecucionSql(
        EJ_B,
        PLAN_B,
        OBJ_B,
        EMPRESA_X,
        "Ronda B",
        [PB1],
        hoyInicio,
        "now() + interval '1 hour'",
        "pendiente",
      ),
      ejecucionSql(
        EJ_Y,
        PLAN_Y,
        OBJ_Y,
        EMPRESA_Y,
        "Ronda Y",
        [PY1],
        hoyInicio,
        cerrada,
        "pendiente",
      ),
    ].join("\n"),
  );

  // Fichajes: g1 (guardia_x) e g2 en turno; g3 con ingreso y luego egreso (no esta en turno);
  // guardia_y en turno en la empresa Y.
  const f = await servicio.from("fichaje").insert([
    fichaje(USUARIOS.guardia_x.id, OBJ_A, "ingreso", 120, {
      fuera_de_zona: true,
    }),
    fichaje(guardia2, OBJ_B, "ingreso", 60, { precision_baja: true }),
    fichaje(guardia3, OBJ_A, "ingreso", 240),
    fichaje(guardia3, OBJ_A, "egreso", 30),
    fichaje(USUARIOS.guardia_y.id, OBJ_Y, "ingreso", 45, {}, EMPRESA_Y),
  ]);
  expect(f.error).toBeNull();

  await servicio.from("tipo_novedad").insert([
    {
      id: TIPO_X,
      empresa_id: EMPRESA_X,
      nombre: "D9 Aviso",
      gravedad: "media",
    },
    {
      id: TIPO_CRIT_X,
      empresa_id: EMPRESA_X,
      nombre: "D9 Intrusion",
      gravedad: "critica",
    },
    {
      id: TIPO_Y,
      empresa_id: EMPRESA_Y,
      nombre: "D9 Aviso Y",
      gravedad: "media",
    },
  ]);
  const g1 = USUARIOS.guardia_x.id;
  const n = await servicio
    .from("novedad")
    .insert([
      novedad(NOV_VIEJA, OBJ_A, TIPO_X, "info", "Vieja informativa", 600, g1),
      novedad(NOV_MEDIA, OBJ_A, TIPO_X, "media", "Media reciente", 30, g1),
      novedad(
        NOV_CRITICA,
        OBJ_A,
        TIPO_CRIT_X,
        "critica",
        "Intrusion en el porton",
        5,
        guardia2,
      ),
      novedad(NOV_CORREGIDA, OBJ_A, TIPO_X, "alta", "Texto con error", 200, g1),
      novedad(
        NOV_CORRECCION,
        OBJ_A,
        TIPO_X,
        "alta",
        "Texto corregido",
        100,
        g1,
        { corrige_a: NOV_CORREGIDA },
      ),
      novedad(NOV_B, OBJ_B, TIPO_X, "media", "Novedad de B", 20, guardia2),
      novedad(
        NOV_Y,
        OBJ_Y,
        TIPO_Y,
        "critica",
        "Novedad de la empresa Y",
        1,
        USUARIOS.guardia_y.id,
        {},
        EMPRESA_Y,
      ),
    ]);
  expect(n.error).toBeNull();

  // Escaneos: validos e invalidos de hoy, uno de ayer, uno con token desconocido (sin objetivo).
  const e = await servicio.from("escaneo").insert([
    escaneo(g1, {
      ronda_ejecucion_id: EJ_PENDIENTE,
      punto_control_id: PA1,
      valido: true,
      motivos: [],
      distancia_m: 4,
      qr_token_leido: "tok-d9-valido",
    }),
    escaneo(g1, {
      ronda_ejecucion_id: EJ_PENDIENTE,
      punto_control_id: PA2,
      distancia_m: 48.5,
      qr_token_leido: "tok-d9-radio",
    }),
    escaneo(guardia2, {
      ronda_ejecucion_id: EJ_B,
      punto_control_id: PB1,
      motivos: ["sin_turno"],
      qr_token_leido: "tok-d9-b",
    }),
    escaneo(g1, {
      motivos: ["token_desconocido"],
      qr_token_leido: "tok-d9-desconocido",
    }),
    escaneo(g1, {
      ronda_ejecucion_id: EJ_PENDIENTE,
      punto_control_id: PA2,
      qr_token_leido: "tok-d9-ayer",
      servidor_en: new Date(Date.now() - 36 * 3600_000).toISOString(),
    }),
    escaneo(
      USUARIOS.guardia_y.id,
      {
        ronda_ejecucion_id: EJ_Y,
        punto_control_id: PY1,
        qr_token_leido: "tok-d9-y",
      },
      EMPRESA_Y,
    ),
  ]);
  expect(e.error).toBeNull();

  // Un objetivo con mas filas que el limite del panel (15): 17 novedades y 17 invalidos.
  const g1m = USUARIOS.guardia_x.id;
  const muchas = await servicio
    .from("novedad")
    .insert(
      Array.from({ length: 17 }, (_, i) =>
        novedad(
          randomUUID(),
          OBJ_MUCHAS,
          TIPO_X,
          "info",
          `Masiva ${String(i).padStart(2, "0")}`,
          100 - i,
          g1m,
        ),
      ),
    );
  expect(muchas.error).toBeNull();
  const muchosEsc = await servicio.from("escaneo").insert(
    Array.from({ length: 17 }, (_, i) =>
      escaneo(g1m, {
        punto_control_id: PM1,
        qr_token_leido: `tok-d9-m${i}`,
        servidor_en: new Date(Date.now() - i * 1000).toISOString(),
      }),
    ),
  );
  expect(muchosEsc.error).toBeNull();
  // El escaneo "de ayer" debe serlo en hora local (36 h atras siempre lo es).
  // Progreso: un punto valido en la ronda pendiente (puntos_ok = 1).
});

afterAll(async () => {
  limpiar();
  while (extras.length) {
    const id = extras.pop()!;
    sqlAdmin(`delete from public.perfil where id = '${id}';`);
    await servicio.auth.admin.deleteUser(id);
  }
});

const soloMios = <T extends { objetivoId: string | null }>(filas: T[]) =>
  filas.filter((r) => r.objetivoId && TODOS.includes(r.objetivoId));

describe("guardias en turno (R7.1)", () => {
  it("lista a los guardias con ingreso sin egreso: 2 en turno, y no el que ya ficho egreso", async () => {
    const r = soloMios(await guardiasEnTurno(supervisorX, {}));
    expect(r.map((g) => g.guardiaId).sort()).toEqual(
      [USUARIOS.guardia_x.id, guardia2].sort(),
    );
    const dos = r.find((g) => g.guardiaId === guardia2)!;
    expect(dos).toMatchObject({
      objetivoId: OBJ_B,
      objetivo: "D9 Planta B",
      fueraDeZona: false,
      precisionBaja: true,
    });
    expect(Date.now() - new Date(dos.desde).getTime()).toBeGreaterThan(
      59 * 60_000,
    );
    expect(r.find((g) => g.guardiaId === guardia3)).toBeUndefined();
    expect(r.find((g) => g.guardiaId === USUARIOS.guardia_x.id)).toMatchObject({
      fueraDeZona: true,
      precisionBaja: false,
      objetivoId: OBJ_A,
    });
  });

  it("no expone coordenadas (R7.4: nada de GPS continuo, solo hechos de fichaje)", async () => {
    const r = await guardiasEnTurno(supervisorX, {});
    for (const g of r) {
      expect(Object.keys(g)).not.toContain("lat");
      expect(Object.keys(g)).not.toContain("lng");
    }
    const { data } = await supervisorX
      .from("panel_guardias_en_turno")
      .select("*")
      .limit(1);
    expect(Object.keys(data?.[0] ?? {})).not.toEqual(
      expect.arrayContaining(["lat"]),
    );
  });

  it("el filtro por objetivo deja solo los de ese objetivo", async () => {
    const r = await guardiasEnTurno(supervisorX, { objetivoId: OBJ_B });
    expect(r.map((g) => g.guardiaId)).toEqual([guardia2]);
  });

  it("estado vacio: un objetivo sin guardias devuelve lista vacia, no error", async () => {
    expect(
      await guardiasEnTurno(supervisorX, { objetivoId: OBJ_VACIO }),
    ).toEqual([]);
  });
});

describe("rondas del dia (R7.1)", () => {
  const delDia = async (c: SupabaseClient, filtro = {}) =>
    (await rondasDeHoy(c, filtro)).filter((r) => TODOS.includes(r.objetivoId));

  it("devuelve las ejecuciones del dia local (la de 23:30 de ayer no entra)", async () => {
    const r = await delDia(supervisorX);
    const ids = r.map((x) => x.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        EJ_VENCIDA,
        EJ_INCOMPLETA,
        EJ_PENDIENTE,
        EJ_COMPLETA,
        EJ_B,
        EJ_FUTURA,
      ]),
    );
    expect(ids).not.toContain(EJ_AYER);
    expect(ids).not.toContain(EJ_Y);
  });

  it("estado efectivo: pendiente con ventana cerrada = vencida; en curso con ventana cerrada = incompleta", async () => {
    const r = await delDia(supervisorX);
    const por = (id: string) => r.find((x) => x.id === id)!;
    expect(por(EJ_VENCIDA)).toMatchObject({
      estado: "pendiente",
      estadoEfectivo: "vencida",
    });
    expect(por(EJ_INCOMPLETA)).toMatchObject({
      estado: "en_curso",
      estadoEfectivo: "incompleta",
    });
    expect(por(EJ_PENDIENTE)).toMatchObject({
      estado: "pendiente",
      estadoEfectivo: "pendiente",
    });
    expect(por(EJ_COMPLETA)).toMatchObject({ estadoEfectivo: "completa" });
    expect(por(EJ_FUTURA)).toMatchObject({ estadoEfectivo: "pendiente" });
  });

  it("trae plan, objetivo, total de puntos y puntos escaneados validos", async () => {
    const r = await delDia(supervisorX);
    const p = r.find((x) => x.id === EJ_PENDIENTE)!;
    expect(p).toMatchObject({
      plan: "Ronda A3",
      objetivo: "D9 Planta A",
      puntosTotal: 2,
      puntosOk: 1,
    });
    expect(r.find((x) => x.id === EJ_VENCIDA)).toMatchObject({
      puntosTotal: 2,
      puntosOk: 0,
    });
  });

  it("ordena por hora de inicio", async () => {
    const r = await rondasDeHoy(supervisorX, {});
    const ts = r.map((x) => new Date(x.programadaInicio).getTime());
    expect(ts).toEqual([...ts].sort((a, b) => a - b));
  });

  it("filtro por objetivo A: solo rondas de A", async () => {
    const r = await delDia(supervisorX, { objetivoId: OBJ_A });
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((x) => x.objetivoId === OBJ_A)).toBe(true);
    expect(r.map((x) => x.id)).not.toContain(EJ_B);
  });

  it("estado vacio: objetivo sin rondas hoy devuelve lista vacia", async () => {
    expect(await rondasDeHoy(supervisorX, { objetivoId: OBJ_VACIO })).toEqual(
      [],
    );
  });
});

describe("novedades recientes (R7.1)", () => {
  it("devuelve las mas nuevas primero", async () => {
    const r = (await novedadesRecientes(supervisorX, {}, 50)).filter((n) =>
      TODOS.includes(n.objetivoId),
    );
    const ids = r.map((n) => n.id);
    expect(ids.indexOf(NOV_CRITICA)).toBeLessThan(ids.indexOf(NOV_B));
    expect(ids.indexOf(NOV_B)).toBeLessThan(ids.indexOf(NOV_MEDIA));
    expect(ids.indexOf(NOV_MEDIA)).toBeLessThan(ids.indexOf(NOV_CORRECCION));
    expect(ids.indexOf(NOV_CORRECCION)).toBeLessThan(
      ids.indexOf(NOV_CORREGIDA),
    );
    expect(ids.indexOf(NOV_CORREGIDA)).toBeLessThan(ids.indexOf(NOV_VIEJA));
    const tiempos = r.map((n) => new Date(n.servidorEn).getTime());
    expect(tiempos).toEqual([...tiempos].sort((a, b) => b - a));
  });

  it("incluye gravedad, tipo, autor, objetivo y si fue corregida", async () => {
    const r = await novedadesRecientes(supervisorX, { objetivoId: OBJ_A }, 50);
    const crit = r.find((n) => n.id === NOV_CRITICA)!;
    expect(crit).toMatchObject({
      gravedad: "critica",
      tipo: "D9 Intrusion",
      guardia: "Dash Guardia Dos",
      objetivo: "D9 Planta A",
      texto: "Intrusion en el porton",
      corregida: false,
    });
    expect(r.find((n) => n.id === NOV_CORREGIDA)?.corregida).toBe(true);
    expect(r.find((n) => n.id === NOV_CORRECCION)?.corregida).toBe(false);
  });

  it("respeta el limite", async () => {
    const r = await novedadesRecientes(supervisorX, { objetivoId: OBJ_A }, 2);
    expect(r.map((n) => n.id)).toEqual([NOV_CRITICA, NOV_MEDIA]);
  });

  it("filtro por objetivo: solo las de ese objetivo", async () => {
    const r = await novedadesRecientes(supervisorX, { objetivoId: OBJ_B }, 50);
    expect(r.map((n) => n.id)).toEqual([NOV_B]);
  });

  it("estado vacio: objetivo sin novedades devuelve lista vacia", async () => {
    expect(
      await novedadesRecientes(supervisorX, { objetivoId: OBJ_VACIO }, 10),
    ).toEqual([]);
  });
});

describe("escaneos invalidos del dia (R7.1)", () => {
  it("lista solo los invalidos de hoy: no los validos ni los de ayer", async () => {
    const r = await escaneosInvalidosHoy(supervisorX, {}, 50);
    const tokens = r.map((e) => e.motivos.join(",") + "|" + (e.punto ?? ""));
    const mios = r.filter(
      (e) =>
        e.objetivoId === null ||
        (TODOS.includes(e.objetivoId) && e.objetivoId !== OBJ_MUCHAS),
    );
    expect(mios.length).toBe(3); // fuera_de_radio (A), sin_turno (B), token desconocido (sin objetivo)
    expect(tokens.join(" ")).not.toContain("tok-d9-ayer");
    expect(mios.every((e) => e.motivos.length > 0)).toBe(true);
  });

  it("trae motivo, guardia, punto, objetivo y distancia", async () => {
    const r = await escaneosInvalidosHoy(
      supervisorX,
      { objetivoId: OBJ_A },
      50,
    );
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({
      guardia: expect.any(String),
      objetivo: "D9 Planta A",
      motivos: ["fuera_de_radio"],
      distanciaM: 48.5,
    });
    expect(r[0].punto).toMatch(/D9/);
  });

  it("filtro por objetivo B: solo el de B", async () => {
    const r = await escaneosInvalidosHoy(
      supervisorX,
      { objetivoId: OBJ_B },
      50,
    );
    expect(r).toHaveLength(1);
    expect(r[0].motivos).toEqual(["sin_turno"]);
  });

  it("el escaneo con token desconocido no tiene objetivo y solo aparece sin filtro", async () => {
    const todos = await escaneosInvalidosHoy(supervisorX, {}, 50);
    const desconocido = todos.find((e) =>
      e.motivos.includes("token_desconocido"),
    );
    expect(desconocido).toMatchObject({
      objetivoId: null,
      objetivo: null,
      punto: null,
    });
    const filtrado = await escaneosInvalidosHoy(
      supervisorX,
      { objetivoId: OBJ_A },
      50,
    );
    expect(
      filtrado.find((e) => e.motivos.includes("token_desconocido")),
    ).toBeUndefined();
  });

  it("no expone coordenadas del escaneo (R7.4)", async () => {
    const { data } = await supervisorX
      .from("panel_escaneos_invalidos_hoy")
      .select("*")
      .limit(1);
    const cols = Object.keys(data?.[0] ?? {});
    expect(cols.length).toBeGreaterThan(0);
    expect(cols).not.toContain("lat");
    expect(cols).not.toContain("lng");
  });

  it("estado vacio: objetivo sin escaneos invalidos devuelve lista vacia", async () => {
    expect(
      await escaneosInvalidosHoy(supervisorX, { objetivoId: OBJ_VACIO }, 10),
    ).toEqual([]);
  });
});

describe("obtenerPanel: todo junto con estados vacios explicitos", () => {
  it("por defecto acota novedades y escaneos invalidos a 15, las mas nuevas primero", async () => {
    const p = await obtenerPanel(supervisorX, { objetivoId: OBJ_MUCHAS });
    expect(p.novedades).toHaveLength(LIMITE_NOVEDADES);
    expect(p.novedades[0].texto).toBe("Masiva 16");
    expect(p.novedades.at(-1)?.texto).toBe("Masiva 02");
    expect(p.escaneosInvalidos).toHaveLength(LIMITE_ESCANEOS);
    expect(p.escaneosInvalidos[0].relojSospechoso).toBe(false);
    const ts = p.escaneosInvalidos.map((e) => new Date(e.servidorEn).getTime());
    expect(ts).toEqual([...ts].sort((a, b) => b - a));
    expect(LIMITE_NOVEDADES).toBe(15);
    expect(LIMITE_ESCANEOS).toBe(15);
  });

  it("el limite explicito de escaneos invalidos se respeta", async () => {
    const r = await escaneosInvalidosHoy(
      supervisorX,
      { objetivoId: OBJ_MUCHAS },
      3,
    );
    expect(r).toHaveLength(3);
  });

  it("guardias en turno van del ingreso mas antiguo al mas reciente", async () => {
    const r = soloMios(await guardiasEnTurno(supervisorX, {}));
    expect(r.map((g) => g.guardiaId)).toEqual([
      USUARIOS.guardia_x.id,
      guardia2,
    ]);
  });

  it("una consulta que la base rechaza (sin sesion) falla con error, no devuelve vacio", async () => {
    const anon = createClient(API_URL, API_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    await expect(guardiasEnTurno(anon, {})).rejects.toThrow();
    await expect(rondasDeHoy(anon, {})).rejects.toThrow();
    await expect(novedadesRecientes(anon, {})).rejects.toThrow();
    await expect(escaneosInvalidosHoy(anon, {})).rejects.toThrow();
  });

  it("un objetivo sin datos da cuatro listas vacias (no error)", async () => {
    expect(await obtenerPanel(supervisorX, { objetivoId: OBJ_VACIO })).toEqual({
      enTurno: [],
      rondas: [],
      novedades: [],
      escaneosInvalidos: [],
    });
  });

  it("con filtro por objetivo A solo hay datos de A", async () => {
    const p = await obtenerPanel(supervisorX, { objetivoId: OBJ_A });
    expect(p.enTurno.every((g) => g.objetivoId === OBJ_A)).toBe(true);
    expect(p.rondas.every((r) => r.objetivoId === OBJ_A)).toBe(true);
    expect(p.novedades.every((n) => n.objetivoId === OBJ_A)).toBe(true);
    expect(p.escaneosInvalidos.every((e) => e.objetivoId === OBJ_A)).toBe(true);
    expect(
      p.enTurno.length + p.rondas.length + p.novedades.length,
    ).toBeGreaterThan(0);
  });

  it("el admin ve lo mismo que el supervisor de su empresa", async () => {
    const s = await obtenerPanel(supervisorX, { objetivoId: OBJ_A });
    const a = await obtenerPanel(adminX, { objetivoId: OBJ_A });
    expect(a).toEqual(s);
  });
});

describe("aislamiento por empresa y por rol (R7.3, R1.3)", () => {
  const vistas = [
    "panel_guardias_en_turno",
    "panel_rondas_hoy",
    "panel_novedades_recientes",
    "panel_escaneos_invalidos_hoy",
  ];

  it("el supervisor de Y no ve NADA de la empresa X en ninguna vista", async () => {
    for (const v of vistas) {
      const { data, error } = await supervisorY.from(v).select("*");
      expect(error, v).toBeNull();
      expect(
        (data ?? []).filter((f) => f.empresa_id === EMPRESA_X),
        v,
      ).toEqual([]);
    }
    const p = await obtenerPanel(supervisorY, {});
    const ids = JSON.stringify(p);
    for (const o of OBJETIVOS_X) expect(ids).not.toContain(o);
    expect(ids).not.toContain("Dash Guardia");
  });

  it("el supervisor de Y si ve lo suyo", async () => {
    const p = await obtenerPanel(supervisorY, { objetivoId: OBJ_Y });
    expect(p.enTurno).toHaveLength(1);
    expect(p.rondas.map((r) => r.id)).toEqual([EJ_Y]);
    expect(p.novedades.map((n) => n.id)).toEqual([NOV_Y]);
    expect(p.escaneosInvalidos).toHaveLength(1);
  });

  it("el supervisor de X pidiendo un objetivo de Y recibe vacio", async () => {
    const p = await obtenerPanel(supervisorX, { objetivoId: OBJ_Y });
    expect(p).toEqual({
      enTurno: [],
      rondas: [],
      novedades: [],
      escaneosInvalidos: [],
    });
  });

  it("un guardia (aunque este asignado al objetivo) no ve nada en las vistas del panel", async () => {
    for (const v of vistas) {
      const { data, error } = await guardiaX.from(v).select("*");
      expect(error, v).toBeNull();
      expect(data, v).toEqual([]);
    }
  });

  it("sin sesion (anon) no se puede leer ninguna vista", async () => {
    const anon = createClient(API_URL, API_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    for (const v of vistas) {
      const { data } = await anon.from(v).select("*");
      expect(data ?? [], v).toEqual([]);
    }
  });

  it("todas las vistas del panel son security_invoker (la RLS de las tablas aplica)", () => {
    for (const v of vistas) {
      const opciones = sqlConsulta(
        `select coalesce(array_to_string(reloptions, ','), '') from pg_class where relname = '${v}' and relnamespace = 'public'::regnamespace`,
      );
      expect(opciones, v).toContain("security_invoker=true");
    }
  });
});

describe("opciones del filtro: objetivos activos de la empresa", () => {
  it("lista solo los objetivos activos de la empresa, por nombre", async () => {
    const r = await objetivosParaFiltro(supervisorX);
    const mios = r.filter((o) => TODOS.includes(o.id));
    // orden alfabetico en espanol (no binario): "álamo" antes que "Zorro"
    expect(mios.map((o) => o.nombre)).toEqual([
      "D9 álamo",
      "D9 Muchas",
      "D9 Planta A",
      "D9 Planta B",
      "D9 Vacio",
      "D9 Zorro",
    ]);
    expect(r.map((o) => o.id)).not.toContain(OBJ_Y);
    expect(r.map((o) => o.id)).not.toContain(OBJ_INACTIVO);
    const nombres = r.map((o) => o.nombre);
    expect(nombres).toEqual(
      [...nombres].sort((a, b) =>
        a.localeCompare(b, "es", { sensitivity: "base" }),
      ),
    );
  });

  it("el supervisor de Y no recibe objetivos de X", async () => {
    const r = await objetivosParaFiltro(supervisorY);
    expect(r.map((o) => o.id)).toContain(OBJ_Y);
    for (const o of OBJETIVOS_X) expect(r.map((x) => x.id)).not.toContain(o);
  });

  it("tz de la empresa de cada usuario", async () => {
    sqlAdmin(
      `update public.empresa set tz = 'America/Montevideo' where id = '${EMPRESA_Y}';`,
    );
    try {
      expect(await tzDeEmpresa(supervisorY)).toBe("America/Montevideo");
    } finally {
      sqlAdmin(
        `update public.empresa set tz = 'America/Argentina/Buenos_Aires' where id = '${EMPRESA_Y}';`,
      );
    }
  });

  it("tz de la empresa (por defecto Buenos Aires)", async () => {
    expect(await tzDeEmpresa(supervisorX)).toBe(
      "America/Argentina/Buenos_Aires",
    );
  });
});
