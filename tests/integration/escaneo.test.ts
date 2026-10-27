import { randomUUID } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import fixtures from "../fixtures/validar-escaneo.json";
import {
  clientePorUsuario,
  clienteServicio,
  EMPRESA_X,
  EMPRESA_Y,
  sqlAdmin,
  sqlConsulta,
  USUARIOS,
} from "./helpers";

// Slice 6 (6.5-6.9): escaneo inmutable, registrar_escaneo (idempotente, valida contra el
// snapshot), recalcular_estado (decision #240), cerrar_vencidas y helpers de acceso.

const OBJ = "bbbbbbbb-0000-0000-0000-0000000006a1"; // X, asignado
const OBJ2 = "bbbbbbbb-0000-0000-0000-0000000006a2"; // X, asignado
const OBJ_NOASIG = "bbbbbbbb-0000-0000-0000-0000000006a3"; // X, no asignado
const OBJ_Y = "bbbbbbbb-0000-0000-0000-0000000006a4"; // Y
const OBJETIVOS = [OBJ, OBJ2, OBJ_NOASIG, OBJ_Y];
const PLAN_LIBRE = "cccccccc-0000-0000-0000-0000000006b1";
const PLAN_ORDEN = "cccccccc-0000-0000-0000-0000000006b2";
const PLAN_OTRO = "cccccccc-0000-0000-0000-0000000006b3"; // plan de OBJ2

const PUNTO_ID: Record<string, string> = {
  A: "dddddddd-0000-0000-0000-0000000006c1",
  B: "dddddddd-0000-0000-0000-0000000006c2",
  C: "dddddddd-0000-0000-0000-0000000006c3",
  D: "dddddddd-0000-0000-0000-0000000006c4",
  OTRO: "dddddddd-0000-0000-0000-0000000006c5",
  NOASIG: "dddddddd-0000-0000-0000-0000000006c6",
  Y: "dddddddd-0000-0000-0000-0000000006c7",
};
const TOKEN: Record<string, string> = {
  A: "tok-s6-a",
  B: "tok-s6-b",
  C: "tok-s6-c",
  D: "tok-s6-d",
  OTRO: "tok-s6-otro",
  NOASIG: "tok-s6-noasig",
  Y: "tok-s6-y",
  DESCONOCIDO: "desc-s6-desconocido",
};
const OBJ_DE_PUNTO: Record<string, string> = {
  A: OBJ,
  B: OBJ,
  C: OBJ,
  D: OBJ,
  OTRO: OBJ2,
  NOASIG: OBJ_NOASIG,
  Y: OBJ_Y,
};
const COORD = fixtures.puntos as Record<string, { lat: number; lng: number }>;
const coordDe = (p: string) =>
  COORD[p] ?? { lat: 0, lng: p === "NOASIG" ? 0.05 : 0.06 };

const servicio = clienteServicio();
let guardiaX: SupabaseClient;
let guardiaY: SupabaseClient;
let supervisorX: SupabaseClient;
let supervisorY: SupabaseClient;
let adminX: SupabaseClient;
let contador = 0;

const MIN = 60_000;
const lista = (ids: string[]) => ids.map((i) => `'${i}'`).join(",");

function limpiar() {
  sqlAdmin(`
    delete from public.escaneo where qr_token_leido like '%s6-%'
      or ronda_ejecucion_id in (select id from public.ronda_ejecucion where objetivo_id in (${lista(OBJETIVOS)}));
    delete from public.ronda_ejecucion where objetivo_id in (${lista(OBJETIVOS)});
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

/** Crea una ejecucion del plan con el inicio dado (unico por llamada) y devuelve id + inicio real. */
async function crearEjecucion(planId: string, inicio: Date) {
  const unico = new Date(inicio.getTime() - contador++);
  const r = await servicio.rpc("insertar_ejecuciones", {
    p_plan_id: planId,
    p_inicios: [unico.toISOString()],
  });
  expect(r.error).toBeNull();
  const f = await servicio
    .from("ronda_ejecucion")
    .select("id, programada_inicio")
    .eq("plan_ronda_id", planId)
    .eq("programada_inicio", unico.toISOString())
    .single();
  return {
    id: f.data!.id as string,
    inicio: new Date(f.data!.programada_inicio),
  };
}

type Escaneo = {
  punto: string;
  norteM?: number;
  precisionM?: number;
  dispositivoEn: Date;
  ronda: string | null;
  id?: string;
  /** Hora del reloj del dispositivo al enviar; undefined = no se manda el parametro. */
  enviadoEn?: Date | null;
  /** Origen de la ubicacion; undefined = no se manda (cliente viejo: `actual`). */
  origen?: "actual" | "previa" | "sin_gps";
  /** Solo con origen `previa`: minutos entre la ubicacion y dispositivoEn. */
  edadUbicacionMin?: number;
};
function escanear(c: SupabaseClient, e: Escaneo) {
  const co = coordDe(e.punto);
  const sinGps = e.origen === "sin_gps";
  return c.rpc("registrar_escaneo", {
    p_id: e.id ?? randomUUID(),
    p_qr_token: TOKEN[e.punto],
    p_ronda_ejecucion_id: e.ronda,
    p_lat: sinGps
      ? null
      : co.lat + (e.norteM ?? 2) / fixtures.metrosPorGradoLat,
    p_lng: sinGps ? null : co.lng,
    p_precision_m: sinGps ? null : (e.precisionM ?? 10),
    p_dispositivo_en: e.dispositivoEn.toISOString(),
    ...(e.enviadoEn === undefined
      ? {}
      : { p_enviado_en: e.enviadoEn?.toISOString() ?? null }),
    ...(e.origen === undefined
      ? {}
      : {
          p_origen_ubicacion: e.origen,
          p_ubicacion_en:
            e.origen === "previa"
              ? new Date(
                  e.dispositivoEn.getTime() - (e.edadUbicacionMin ?? 0) * MIN,
                ).toISOString()
              : null,
        }),
  });
}
const enMin = (inicio: Date, m: number) => new Date(inicio.getTime() + m * MIN);

async function estadoDe(id: string) {
  const r = await servicio
    .from("ronda_ejecucion")
    .select("estado, sincronizada_tarde, ventana_fin")
    .eq("id", id)
    .single();
  return r.data!;
}

async function cuantosEscaneos(ronda: string) {
  const r = await servicio
    .from("escaneo")
    .select("id", { count: "exact", head: true })
    .eq("ronda_ejecucion_id", ronda);
  return r.count;
}

beforeAll(async () => {
  limpiar();
  sqlAdmin(`
    delete from public.plan_ronda_punto where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.plan_ronda where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.punto_control where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.asignacion_objetivo where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.objetivo where id in (${lista(OBJETIVOS)});
  `);
  await servicio.from("objetivo").insert([
    { id: OBJ, empresa_id: EMPRESA_X, nombre: "S6-1" },
    { id: OBJ2, empresa_id: EMPRESA_X, nombre: "S6-2" },
    { id: OBJ_NOASIG, empresa_id: EMPRESA_X, nombre: "S6-3" },
    { id: OBJ_Y, empresa_id: EMPRESA_Y, nombre: "S6-Y" },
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
  await servicio.from("punto_control").insert(
    Object.keys(PUNTO_ID).map((k, i) => ({
      id: PUNTO_ID[k],
      empresa_id: k === "Y" ? EMPRESA_Y : EMPRESA_X,
      objetivo_id: OBJ_DE_PUNTO[k],
      nombre: `P-${k}`,
      lat: coordDe(k).lat,
      lng: coordDe(k).lng,
      radio_m: fixtures.radioM,
      orden_sugerido: i + 1,
      qr_token: TOKEN[k],
    })),
  );
  const plan = (id: string, objetivo: string, ordenObligatorio: boolean) => ({
    id,
    empresa_id: EMPRESA_X,
    objetivo_id: objetivo,
    nombre: `Plan ${id.slice(-2)}`,
    orden_obligatorio: ordenObligatorio,
    frecuencia: "horarios_fijos",
    horarios: ["08:00"],
    ventana_min: fixtures.ventanaMin,
    tolerancia_min: fixtures.toleranciaMin,
  });
  await servicio
    .from("plan_ronda")
    .insert([
      plan(PLAN_LIBRE, OBJ, false),
      plan(PLAN_ORDEN, OBJ, true),
      plan(PLAN_OTRO, OBJ2, false),
    ]);
  const pp = (
    planId: string,
    objetivo: string,
    punto: string,
    orden: number,
  ) => ({
    plan_ronda_id: planId,
    punto_control_id: PUNTO_ID[punto],
    objetivo_id: objetivo,
    empresa_id: EMPRESA_X,
    orden,
  });
  const r = await servicio
    .from("plan_ronda_punto")
    .insert([
      ...["A", "B", "C"].flatMap((p, i) => [
        pp(PLAN_LIBRE, OBJ, p, i + 1),
        pp(PLAN_ORDEN, OBJ, p, i + 1),
      ]),
      pp(PLAN_OTRO, OBJ2, "OTRO", 1),
    ]);
  expect(r.error).toBeNull();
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
    delete from public.plan_ronda_punto where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.plan_ronda where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.punto_control where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.asignacion_objetivo where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.objetivo where id in (${lista(OBJETIVOS)});
  `);
});

// ---------------------------------------------------------------------------
describe("paridad TS <-> SQL: mismas fixtures que validar-escaneo.test.ts", () => {
  it.each(fixtures.casos)("$nombre", async (caso) => {
    const conTurno = !("sinTurno" in caso && caso.sinTurno);
    if (conTurno) await ingreso(guardiaX);
    const { id, inicio } = await crearEjecucion(
      caso.ordenObligatorio ? PLAN_ORDEN : PLAN_LIBRE,
      new Date(Date.now() - 3 * MIN),
    );
    const previos = (caso as { previos?: string[] }).previos ?? [];
    for (const [i, p] of previos.entries()) {
      const pre = await escanear(guardiaX, {
        punto: p,
        dispositivoEn: enMin(inicio, i + 1),
        ronda: id,
      });
      expect(pre.data?.valido).toBe(true);
    }
    const e = caso.escaneo as {
      punto: string;
      norteM?: number;
      precisionM?: number;
      minDesdeInicio: number;
      origen?: "actual" | "previa" | "sin_gps";
      edadUbicacionMin?: number;
    };
    // `interior` aplica solo a este caso (al punto escaneado).
    const interior = "interior" in caso && caso.interior === true;
    await servicio
      .from("punto_control")
      .update({ interior })
      .eq("id", PUNTO_ID[e.punto]);
    const r = await escanear(guardiaX, {
      punto: e.punto,
      norteM: e.norteM,
      precisionM: e.precisionM,
      dispositivoEn: enMin(inicio, e.minDesdeInicio),
      ronda: id,
      origen: e.origen,
      edadUbicacionMin: e.edadUbicacionMin,
    });
    if (interior) {
      await servicio
        .from("punto_control")
        .update({ interior: false })
        .eq("id", PUNTO_ID[e.punto]);
    }
    expect(r.error).toBeNull();
    expect([...r.data.motivos].sort()).toEqual(
      [...caso.esperado.motivos].sort(),
    );
    expect(r.data.valido).toBe(caso.esperado.valido);
    if (caso.esperado.distanciaM === null)
      expect(r.data.distancia_m).toBeNull();
    else expect(r.data.distancia_m).toBeCloseTo(caso.esperado.distanciaM, 1);
  });
});

// ---------------------------------------------------------------------------
describe("registrar_escaneo: contrato", () => {
  it("el mismo UUID dos veces deja 1 fila y la 2da respuesta es la misma", async () => {
    await ingreso(guardiaX);
    const { id, inicio } = await crearEjecucion(
      PLAN_LIBRE,
      enMin(new Date(), -3),
    );
    const uuid = randomUUID();
    const base = {
      punto: "A",
      dispositivoEn: enMin(inicio, 2),
      ronda: id,
      id: uuid,
    };
    const r1 = await escanear(guardiaX, base);
    const r2 = await escanear(guardiaX, base);
    expect(r1.error).toBeNull();
    expect(r2.error).toBeNull();
    expect(r2.data).toEqual(r1.data);
    expect(await cuantosEscaneos(id)).toBe(1);
  });

  it("reintento de un escaneo invalido tambien devuelve el mismo resultado", async () => {
    await ingreso(guardiaX);
    const { id, inicio } = await crearEjecucion(
      PLAN_LIBRE,
      enMin(new Date(), -3),
    );
    const base = {
      punto: "A",
      norteM: 90,
      dispositivoEn: enMin(inicio, 2),
      ronda: id,
      id: randomUUID(),
    };
    const r1 = await escanear(guardiaX, base);
    const r2 = await escanear(guardiaX, base);
    expect(r1.data.valido).toBe(false);
    expect(r2.data).toEqual(r1.data);
    expect(await cuantosEscaneos(id)).toBe(1);
  });

  it("el UUID de otro guardia no es accesible ni se pisa", async () => {
    await servicio.from("escaneo").insert({
      id: "eeeeeeee-0000-0000-0000-0000000006e1",
      empresa_id: EMPRESA_Y,
      guardia_id: USUARIOS.guardia_y.id,
      qr_token_leido: "tok-s6-ajeno",
      dispositivo_en: new Date().toISOString(),
      lat: 0,
      lng: 0,
      precision_m: 1,
      valido: false,
      motivos: ["token_desconocido"],
    });
    const r = await escanear(guardiaX, {
      punto: "A",
      dispositivoEn: new Date(),
      ronda: null,
      id: "eeeeeeee-0000-0000-0000-0000000006e1",
    });
    expect(r.error?.code).toBe("42501");
  });

  it.each([
    ["supervisor", () => supervisorX],
    ["admin", () => adminX],
  ])("%s no puede registrar escaneos", async (_n, cliente) => {
    const r = await escanear(cliente(), {
      punto: "A",
      dispositivoEn: new Date(),
      ronda: null,
    });
    expect(r.error?.code).toBe("42501");
  });

  it("sin sesion (anon) no puede ejecutar la RPC", async () => {
    const { createClient } = await import("@supabase/supabase-js");
    const { API_ANON_KEY, API_URL } = await import("./helpers");
    const anon = createClient(API_URL, API_ANON_KEY);
    const r = await escanear(anon, {
      punto: "A",
      dispositivoEn: new Date(),
      ronda: null,
    });
    expect(r.error).not.toBeNull();
  });

  it("sin ubicacion rechaza y no crea la fila", async () => {
    const id = randomUUID();
    const r = await guardiaX.rpc("registrar_escaneo", {
      p_id: id,
      p_qr_token: TOKEN.A,
      p_ronda_ejecucion_id: null,
      p_lat: null,
      p_lng: null,
      p_precision_m: null,
      p_dispositivo_en: new Date().toISOString(),
    });
    expect(r.error?.message).toContain("ubicacion_requerida");
    const f = await servicio.from("escaneo").select("id").eq("id", id);
    expect(f.data).toEqual([]);
  });

  it("un escaneo invalido se persiste con valido=false y motivos", async () => {
    await ingreso(guardiaX);
    const { id, inicio } = await crearEjecucion(
      PLAN_LIBRE,
      enMin(new Date(), -3),
    );
    const uuid = randomUUID();
    await escanear(guardiaX, {
      punto: "A",
      norteM: 90,
      dispositivoEn: enMin(inicio, 1),
      ronda: id,
      id: uuid,
    });
    const f = await servicio
      .from("escaneo")
      .select("*")
      .eq("id", uuid)
      .single();
    expect(f.data).toMatchObject({
      valido: false,
      motivos: ["fuera_de_radio"],
      guardia_id: USUARIOS.guardia_x.id,
      empresa_id: EMPRESA_X,
      ronda_ejecucion_id: id,
      punto_control_id: PUNTO_ID.A,
      qr_token_leido: TOKEN.A,
    });
  });

  it("un token desconocido se persiste sin punto ni ronda", async () => {
    const uuid = randomUUID();
    const r = await escanear(guardiaX, {
      punto: "DESCONOCIDO",
      dispositivoEn: new Date(),
      ronda: null,
      id: uuid,
    });
    expect(r.data).toMatchObject({
      valido: false,
      motivos: ["token_desconocido"],
      punto_control_id: null,
      ronda_ejecucion_id: null,
      distancia_m: null,
    });
  });

  it.each([
    ["punto de un objetivo no asignado", "NOASIG", "guardiaX"],
    ["punto de otra empresa", "Y", "guardiaX"],
    ["punto de la empresa X leido por guardia Y", "A", "guardiaY"],
  ])(
    "%s se trata como token_desconocido (sin filtrar datos)",
    async (_n, punto, quien) => {
      const cliente = quien === "guardiaX" ? guardiaX : guardiaY;
      const r = await escanear(cliente, {
        punto,
        dispositivoEn: new Date(),
        ronda: null,
      });
      expect(r.data.motivos).toEqual(["token_desconocido"]);
      expect(r.data.punto_control_id).toBeNull();
    },
  );

  it("un punto desactivado se rechaza y el escaneo previo sigue visible", async () => {
    await ingreso(guardiaX);
    const { id, inicio } = await crearEjecucion(
      PLAN_LIBRE,
      enMin(new Date(), -3),
    );
    const previo = await escanear(guardiaX, {
      punto: "A",
      dispositivoEn: enMin(inicio, 1),
      ronda: id,
    });
    expect(previo.data.valido).toBe(true);
    await servicio
      .from("punto_control")
      .update({ activo: false })
      .eq("id", PUNTO_ID.A);
    try {
      const r = await escanear(guardiaX, {
        punto: "A",
        dispositivoEn: enMin(inicio, 2),
        ronda: id,
      });
      expect(r.data.motivos).toEqual(["token_desconocido"]);
      const v = await guardiaX
        .from("escaneo")
        .select("id")
        .eq("id", previo.data.id);
      expect(v.data).toHaveLength(1);
    } finally {
      await servicio
        .from("punto_control")
        .update({ activo: true })
        .eq("id", PUNTO_ID.A);
    }
  });

  it("un token regenerado invalida el anterior", async () => {
    const nuevo = await adminX.rpc("regenerar_token", {
      p_punto_id: PUNTO_ID.D,
    });
    try {
      expect(nuevo.error).toBeNull();
      const r = await escanear(guardiaX, {
        punto: "D",
        dispositivoEn: new Date(),
        ronda: null,
      });
      expect(r.data.motivos).toEqual(["token_desconocido"]);
    } finally {
      sqlAdmin(
        `update public.punto_control set qr_token = '${TOKEN.D}' where id = '${PUNTO_ID.D}';`,
      );
    }
  });

  it("sin ronda indicada resuelve la ejecucion cuya ventana contiene el escaneo", async () => {
    await ingreso(guardiaX);
    const { id, inicio } = await crearEjecucion(
      PLAN_LIBRE,
      enMin(new Date(), -3),
    );
    const r = await escanear(guardiaX, {
      punto: "B",
      dispositivoEn: enMin(inicio, 2),
      ronda: null,
    });
    expect(r.data.valido).toBe(true);
    expect(r.data.ronda_ejecucion_id).toBe(id);
  });

  it("entre varias ejecuciones elige la que contiene el instante del escaneo", async () => {
    await ingreso(guardiaX);
    const pasada = await crearEjecucion(PLAN_LIBRE, enMin(new Date(), -100));
    const actual = await crearEjecucion(PLAN_LIBRE, enMin(new Date(), -3));
    const r = await escanear(guardiaX, {
      punto: "B",
      dispositivoEn: enMin(actual.inicio, 1),
      ronda: null,
    });
    expect(r.data.valido).toBe(true);
    expect(r.data.ronda_ejecucion_id).toBe(actual.id);
    expect(r.data.ronda_ejecucion_id).not.toBe(pasada.id);
  });

  it("sin ronda vigente es fuera_de_ventana y queda sin ronda", async () => {
    await ingreso(guardiaX);
    const r = await escanear(guardiaX, {
      punto: "B",
      dispositivoEn: new Date(),
      ronda: null,
    });
    expect(r.data.motivos).toEqual(["fuera_de_ventana"]);
    expect(r.data.ronda_ejecucion_id).toBeNull();
  });

  it("una ronda de otra empresa/objetivo no visible se ignora (fuera_de_ventana)", async () => {
    await ingreso(guardiaX);
    const ajena = await crearEjecucion(PLAN_LIBRE, enMin(new Date(), -3));
    // La ejecucion es del objetivo OBJ (visible); una de un objetivo no asignado no lo es.
    sqlAdmin(`
      insert into public.plan_ronda (id, empresa_id, objetivo_id, nombre, frecuencia, horarios, ventana_min)
      values ('cccccccc-0000-0000-0000-0000000006b9', '${EMPRESA_X}', '${OBJ_NOASIG}', 'no visible', 'horarios_fijos', array['08:00']::time[], 10);
      insert into public.plan_ronda_punto values ('cccccccc-0000-0000-0000-0000000006b9', '${PUNTO_ID.NOASIG}', '${OBJ_NOASIG}', '${EMPRESA_X}', 1);`);
    try {
      const noVisible = await crearEjecucion(
        "cccccccc-0000-0000-0000-0000000006b9",
        enMin(new Date(), -3),
      );
      const r = await escanear(guardiaX, {
        punto: "A",
        dispositivoEn: enMin(ajena.inicio, 1),
        ronda: noVisible.id,
      });
      expect(r.data.motivos).toEqual(["fuera_de_ventana"]);
      expect(r.data.ronda_ejecucion_id).toBeNull();
    } finally {
      sqlAdmin(`
        delete from public.ronda_ejecucion where plan_ronda_id = 'cccccccc-0000-0000-0000-0000000006b9';
        delete from public.plan_ronda_punto where plan_ronda_id = 'cccccccc-0000-0000-0000-0000000006b9';
        delete from public.plan_ronda where id = 'cccccccc-0000-0000-0000-0000000006b9';`);
    }
  });

  it("valida contra el SNAPSHOT, no contra el plan vivo", async () => {
    await ingreso(guardiaX);
    const { id, inicio } = await crearEjecucion(
      PLAN_LIBRE,
      enMin(new Date(), -3),
    );
    // El plan vivo cambia despues de generar: sale C y entra D.
    const cambio = await supervisorX.rpc("guardar_puntos_plan", {
      p_plan_id: PLAN_LIBRE,
      p_puntos: [PUNTO_ID.A, PUNTO_ID.B, PUNTO_ID.D],
    });
    expect(cambio.error).toBeNull();
    try {
      const c = await escanear(guardiaX, {
        punto: "C",
        dispositivoEn: enMin(inicio, 1),
        ronda: id,
      });
      const d = await escanear(guardiaX, {
        punto: "D",
        dispositivoEn: enMin(inicio, 2),
        ronda: id,
      });
      expect(c.data.valido).toBe(true);
      expect(d.data.motivos).toEqual(["punto_ajeno"]);
    } finally {
      await supervisorX.rpc("guardar_puntos_plan", {
        p_plan_id: PLAN_LIBRE,
        p_puntos: [PUNTO_ID.A, PUNTO_ID.B, PUNTO_ID.C],
      });
    }
  });

  it("reloj_sospechoso: dispositivo muy atrasado respecto del servidor", async () => {
    await ingreso(guardiaX);
    const { id, inicio } = await crearEjecucion(
      PLAN_LIBRE,
      enMin(new Date(), -60),
    );
    const lejos = await escanear(guardiaX, {
      punto: "A",
      dispositivoEn: enMin(inicio, 5),
      ronda: id,
    });
    expect(lejos.data.reloj_sospechoso).toBe(true);
    const { id: id2 } = await crearEjecucion(PLAN_LIBRE, enMin(new Date(), -3));
    const cerca = await escanear(guardiaX, {
      punto: "A",
      dispositivoEn: new Date(),
      ronda: id2,
    });
    expect(cerca.data.reloj_sospechoso).toBe(false);
  });

  it("reloj_sospechoso es informativo: no invalida", async () => {
    await ingreso(guardiaX);
    const { id, inicio } = await crearEjecucion(
      PLAN_LIBRE,
      enMin(new Date(), -60),
    );
    const r = await escanear(guardiaX, {
      punto: "A",
      dispositivoEn: enMin(inicio, 5),
      ronda: id,
    });
    expect(r.data).toMatchObject({ valido: true, reloj_sospechoso: true });
  });

  it("reloj_sospechoso: dispositivo adelantado respecto del servidor", async () => {
    await ingreso(guardiaX);
    const { id, inicio } = await crearEjecucion(
      PLAN_LIBRE,
      enMin(new Date(), -3),
    );
    const r = await escanear(guardiaX, {
      punto: "A",
      dispositivoEn: enMin(inicio, 14),
      ronda: id,
    });
    expect(r.data.reloj_sospechoso).toBe(true);
  });

  describe("reloj_sospechoso con p_enviado_en (escaneo offline sincronizado tarde)", () => {
    it.each(fixtures.reloj.casos)("paridad con TS: $nombre", async (caso) => {
      await ingreso(guardiaX);
      const { id } = await crearEjecucion(PLAN_LIBRE, enMin(new Date(), -3));
      const ahora = Date.now();
      const r = await escanear(guardiaX, {
        punto: "A",
        dispositivoEn: new Date(ahora - caso.dispositivoMinAntes * MIN),
        ronda: id,
        enviadoEn:
          caso.enviadoMinAntes === null
            ? undefined
            : new Date(ahora - caso.enviadoMinAntes * MIN),
      });
      expect(r.error).toBeNull();
      expect(r.data.reloj_sospechoso).toBe(caso.esperado);
    });

    it("p_enviado_en explicitamente null equivale a no mandarlo (compat)", async () => {
      await ingreso(guardiaX);
      const { id } = await crearEjecucion(PLAN_LIBRE, enMin(new Date(), -3));
      const r = await escanear(guardiaX, {
        punto: "A",
        dispositivoEn: new Date(Date.now() - 30 * MIN),
        ronda: id,
        enviadoEn: null,
      });
      expect(r.error).toBeNull();
      expect(r.data.reloj_sospechoso).toBe(true);
    });

    it("un escaneo valido dentro de la ventana, sincronizado despues del cierre, no marca el reloj", async () => {
      await ingreso(guardiaX);
      // Ronda iniciada hace 40 min (ventana 10 + tolerancia 5): ya cerro.
      const { id, inicio } = await crearEjecucion(
        PLAN_LIBRE,
        enMin(new Date(), -40),
      );
      const r = await escanear(guardiaX, {
        punto: "A",
        dispositivoEn: enMin(inicio, 5),
        ronda: id,
        enviadoEn: new Date(),
      });
      expect(r.data).toMatchObject({ valido: true, reloj_sospechoso: false });
      expect((await estadoDe(id)).sincronizada_tarde).toBe(true);
    });

    it("la respuesta de un reenvio del mismo UUID no recalcula el reloj", async () => {
      await ingreso(guardiaX);
      const { id } = await crearEjecucion(PLAN_LIBRE, enMin(new Date(), -3));
      const base = {
        punto: "A",
        dispositivoEn: new Date(),
        ronda: id,
        id: randomUUID(),
      };
      const r1 = await escanear(guardiaX, { ...base, enviadoEn: new Date() });
      const r2 = await escanear(guardiaX, {
        ...base,
        enviadoEn: new Date(Date.now() - 60 * MIN),
      });
      expect(r1.data.reloj_sospechoso).toBe(false);
      expect(r2.data).toEqual(r1.data);
    });
  });

  it("dos envios simultaneos del mismo UUID dejan 1 fila y ambos responden ok", async () => {
    await ingreso(guardiaX);
    const { id, inicio } = await crearEjecucion(
      PLAN_LIBRE,
      enMin(new Date(), -3),
    );
    const base = {
      punto: "A",
      dispositivoEn: enMin(inicio, 1),
      ronda: id,
      id: randomUUID(),
    };
    const [r1, r2] = await Promise.all([
      escanear(guardiaX, base),
      escanear(guardiaX, base),
    ]);
    expect(r1.error).toBeNull();
    expect(r2.error).toBeNull();
    expect(r2.data).toEqual(r1.data);
    expect(await cuantosEscaneos(id)).toBe(1);
  });

  it("dos escaneos simultaneos del mismo punto cuentan una sola vez", async () => {
    await ingreso(guardiaX);
    const { id, inicio } = await crearEjecucion(
      PLAN_LIBRE,
      enMin(new Date(), -3),
    );
    const mk = () => ({
      punto: "A",
      dispositivoEn: enMin(inicio, 1),
      ronda: id,
    });
    const rs = await Promise.all([
      escanear(guardiaX, mk()),
      escanear(guardiaX, mk()),
    ]);
    expect(rs.map((r) => r.error)).toEqual([null, null]);
    expect(rs.filter((r) => r.data.valido)).toHaveLength(1);
    expect(rs.flatMap((r) => r.data.motivos)).toEqual(["duplicado_punto"]);
  });

  it("guarda como maximo 200 caracteres del token leido", async () => {
    const largo = "x".repeat(500) + "-s6-";
    const uuid = randomUUID();
    const r = await guardiaX.rpc("registrar_escaneo", {
      p_id: uuid,
      p_qr_token: largo,
      p_ronda_ejecucion_id: null,
      p_lat: 0,
      p_lng: 0,
      p_precision_m: 5,
      p_dispositivo_en: new Date().toISOString(),
    });
    expect(r.error).toBeNull();
    expect(r.data.qr_token_leido).toBe(largo.slice(0, 200));
    sqlAdmin(`delete from public.escaneo where id = '${uuid}';`);
  });
});

// ---------------------------------------------------------------------------
describe("estado de la ronda (recalcular_estado)", () => {
  it("pendiente -> en_curso -> completa; invalidos y reescaneos no cambian", async () => {
    await ingreso(guardiaX);
    const { id, inicio } = await crearEjecucion(
      PLAN_LIBRE,
      enMin(new Date(), -3),
    );
    expect((await estadoDe(id)).estado).toBe("pendiente");

    await escanear(guardiaX, {
      punto: "A",
      norteM: 90,
      dispositivoEn: enMin(inicio, 1),
      ronda: id,
    });
    expect((await estadoDe(id)).estado).toBe("pendiente");

    await escanear(guardiaX, {
      punto: "A",
      dispositivoEn: enMin(inicio, 2),
      ronda: id,
    });
    expect((await estadoDe(id)).estado).toBe("en_curso");

    await escanear(guardiaX, {
      punto: "A",
      dispositivoEn: enMin(inicio, 3),
      ronda: id,
    });
    expect((await estadoDe(id)).estado).toBe("en_curso");

    await escanear(guardiaX, {
      punto: "B",
      dispositivoEn: enMin(inicio, 4),
      ronda: id,
    });
    expect((await estadoDe(id)).estado).toBe("en_curso");

    await escanear(guardiaX, {
      punto: "C",
      dispositivoEn: enMin(inicio, 5),
      ronda: id,
    });
    const final = await estadoDe(id);
    expect(final.estado).toBe("completa");
    expect(final.sincronizada_tarde).toBe(false);
  });

  it("un punto con solo escaneos invalidos no cuenta para completar", async () => {
    await ingreso(guardiaX);
    const { id, inicio } = await crearEjecucion(
      PLAN_LIBRE,
      enMin(new Date(), -3),
    );
    await escanear(guardiaX, {
      punto: "B",
      norteM: 90,
      dispositivoEn: enMin(inicio, 1),
      ronda: id,
    });
    for (const [i, p] of ["A", "C"].entries()) {
      await escanear(guardiaX, {
        punto: p,
        dispositivoEn: enMin(inicio, 2 + i),
        ronda: id,
      });
    }
    expect((await estadoDe(id)).estado).toBe("en_curso");
  });

  it("orden obligatorio: un escaneo fuera de orden no avanza la ronda", async () => {
    await ingreso(guardiaX);
    const { id, inicio } = await crearEjecucion(
      PLAN_ORDEN,
      enMin(new Date(), -3),
    );
    const r = await escanear(guardiaX, {
      punto: "C",
      dispositivoEn: enMin(inicio, 1),
      ronda: id,
    });
    expect(r.data.motivos).toEqual(["orden_incorrecto"]);
    expect((await estadoDe(id)).estado).toBe("pendiente");
    for (const [i, p] of ["A", "B", "C"].entries()) {
      const ok = await escanear(guardiaX, {
        punto: p,
        dispositivoEn: enMin(inicio, 2 + i),
        ronda: id,
      });
      expect(ok.data.valido).toBe(true);
    }
    expect((await estadoDe(id)).estado).toBe("completa");
  });

  it("decision #240: un escaneo valido tardio mejora vencida -> incompleta -> completa", async () => {
    await ingreso(guardiaX);
    // Ventana ya cerrada (inicio hace 2 h, cierre hace 1 h 45).
    const { id, inicio } = await crearEjecucion(
      PLAN_LIBRE,
      enMin(new Date(), -120),
    );
    const cierre = await servicio.rpc("cerrar_vencidas");
    expect(cierre.error).toBeNull();
    expect((await estadoDe(id)).estado).toBe("vencida");

    const c = await escanear(guardiaX, {
      punto: "C",
      dispositivoEn: enMin(inicio, 4),
      ronda: id,
    });
    expect(c.data.valido).toBe(true);
    let s = await estadoDe(id);
    expect(s).toMatchObject({ estado: "incompleta", sincronizada_tarde: true });

    await escanear(guardiaX, {
      punto: "A",
      dispositivoEn: enMin(inicio, 5),
      ronda: id,
    });
    expect((await estadoDe(id)).estado).toBe("incompleta");
    await escanear(guardiaX, {
      punto: "B",
      dispositivoEn: enMin(inicio, 6),
      ronda: id,
    });
    s = await estadoDe(id);
    expect(s).toMatchObject({ estado: "completa", sincronizada_tarde: true });
  });

  it("un escaneo tardio con dispositivo_en FUERA de la ventana no mejora nada", async () => {
    await ingreso(guardiaX);
    const { id, inicio } = await crearEjecucion(
      PLAN_LIBRE,
      enMin(new Date(), -120),
    );
    await servicio.rpc("cerrar_vencidas");
    const r = await escanear(guardiaX, {
      punto: "A",
      dispositivoEn: enMin(inicio, 30),
      ronda: id,
    });
    expect(r.data.motivos).toEqual(["fuera_de_ventana"]);
    expect(await estadoDe(id)).toMatchObject({
      estado: "vencida",
      sincronizada_tarde: false,
    });
  });

  it("completa nunca cambia: un escaneo tardio posterior es duplicado_punto", async () => {
    await ingreso(guardiaX);
    const { id, inicio } = await crearEjecucion(
      PLAN_LIBRE,
      enMin(new Date(), -3),
    );
    for (const [i, p] of ["A", "B", "C"].entries()) {
      await escanear(guardiaX, {
        punto: p,
        dispositivoEn: enMin(inicio, 1 + i),
        ronda: id,
      });
    }
    expect((await estadoDe(id)).estado).toBe("completa");
    sqlAdmin(
      `update public.ronda_ejecucion set ventana_fin = clock_timestamp() - interval '1 second' where id = '${id}';`,
    );
    const tardio = await escanear(guardiaX, {
      punto: "A",
      dispositivoEn: enMin(inicio, 1.5),
      ronda: id,
    });
    expect(tardio.data.motivos).toEqual(["duplicado_punto"]);
    await servicio.rpc("cerrar_vencidas");
    expect(await estadoDe(id)).toMatchObject({
      estado: "completa",
      sincronizada_tarde: false,
    });
  });

  it("un escaneo a tiempo no marca sincronizada_tarde aunque la ronda cierre despues", async () => {
    await ingreso(guardiaX);
    const { id, inicio } = await crearEjecucion(
      PLAN_LIBRE,
      enMin(new Date(), -3),
    );
    await escanear(guardiaX, {
      punto: "A",
      dispositivoEn: enMin(inicio, 1),
      ronda: id,
    });
    // La ventana cierra 1 s despues del escaneo de A (que llego a tiempo).
    sqlAdmin(
      `update public.ronda_ejecucion set ventana_fin = clock_timestamp() + interval '1 second' where id = '${id}';`,
    );
    await new Promise((r) => setTimeout(r, 1500));
    await servicio.rpc("cerrar_vencidas");
    expect(await estadoDe(id)).toMatchObject({
      estado: "incompleta",
      sincronizada_tarde: false,
    });
    // B se hizo dentro de la ventana original (offline) y llega ahora: mejora y se marca.
    const b = await escanear(guardiaX, {
      punto: "B",
      dispositivoEn: enMin(inicio, 2),
      ronda: id,
    });
    expect(b.data.valido).toBe(true);
    expect(await estadoDe(id)).toMatchObject({
      estado: "incompleta",
      sincronizada_tarde: true,
    });
  });
});

describe("recalcular_estado directo", () => {
  async function conDosPuntos() {
    await ingreso(guardiaX);
    const e = await crearEjecucion(PLAN_LIBRE, enMin(new Date(), -3));
    for (const [i, p] of ["A", "B"].entries()) {
      await escanear(guardiaX, {
        punto: p,
        dispositivoEn: enMin(e.inicio, 1 + i),
        ronda: e.id,
      });
    }
    return e;
  }

  it("completa es terminal aunque desaparezcan escaneos", async () => {
    const e = await conDosPuntos();
    await escanear(guardiaX, {
      punto: "C",
      dispositivoEn: enMin(e.inicio, 3),
      ronda: e.id,
    });
    expect((await estadoDe(e.id)).estado).toBe("completa");
    sqlAdmin(
      `delete from public.escaneo where ronda_ejecucion_id = '${e.id}' and punto_control_id <> '${PUNTO_ID.A}';`,
    );
    await servicio.rpc("recalcular_estado", { p_ejecucion_id: e.id });
    expect((await estadoDe(e.id)).estado).toBe("completa");
  });

  it("nunca degrada: incompleta no vuelve a vencida", async () => {
    const e = await conDosPuntos();
    sqlAdmin(
      `update public.ronda_ejecucion set ventana_fin = clock_timestamp() - interval '1 second' where id = '${e.id}';`,
    );
    await servicio.rpc("cerrar_vencidas");
    expect((await estadoDe(e.id)).estado).toBe("incompleta");
    sqlAdmin(
      `delete from public.escaneo where ronda_ejecucion_id = '${e.id}';`,
    );
    await servicio.rpc("recalcular_estado", { p_ejecucion_id: e.id });
    expect((await estadoDe(e.id)).estado).toBe("incompleta");
  });

  it("una ejecucion sin puntos en el snapshot no queda completa", async () => {
    const e = await crearEjecucion(PLAN_LIBRE, enMin(new Date(), -3));
    sqlAdmin(
      `update public.ronda_ejecucion set snapshot = jsonb_set(snapshot, '{puntos}', '[]') where id = '${e.id}';`,
    );
    const r = await servicio.rpc("recalcular_estado", { p_ejecucion_id: e.id });
    expect(r.data).toBe("pendiente");
  });

  it("una ronda inexistente falla", async () => {
    const r = await servicio.rpc("recalcular_estado", {
      p_ejecucion_id: randomUUID(),
    });
    expect(r.error?.code).toBe("42501");
  });
});

// ---------------------------------------------------------------------------
describe("cerrar_vencidas (6.9)", () => {
  it("cierra como incompleta (>=1 valido) o vencida (ninguno) y deja intactas las abiertas", async () => {
    await ingreso(guardiaX);
    const conEscaneo = await crearEjecucion(PLAN_LIBRE, enMin(new Date(), -3));
    const sinEscaneo = await crearEjecucion(
      PLAN_LIBRE,
      enMin(new Date(), -240),
    );
    const abierta = await crearEjecucion(PLAN_LIBRE, enMin(new Date(), -1));
    await escanear(guardiaX, {
      punto: "A",
      dispositivoEn: enMin(conEscaneo.inicio, 1),
      ronda: conEscaneo.id,
    });
    sqlAdmin(
      `update public.ronda_ejecucion set ventana_fin = clock_timestamp() - interval '1 second' where id = '${conEscaneo.id}';`,
    );
    const r = await servicio.rpc("cerrar_vencidas");
    expect(r.error).toBeNull();
    expect(r.data).toBeGreaterThanOrEqual(2);
    expect((await estadoDe(conEscaneo.id)).estado).toBe("incompleta");
    expect((await estadoDe(sinEscaneo.id)).estado).toBe("vencida");
    expect((await estadoDe(abierta.id)).estado).toBe("pendiente");
  });

  it("es idempotente: una segunda corrida no cambia nada", async () => {
    const e = await crearEjecucion(PLAN_LIBRE, enMin(new Date(), -240));
    await servicio.rpc("cerrar_vencidas");
    const antes = await estadoDe(e.id);
    const otra = await servicio.rpc("cerrar_vencidas");
    expect(otra.data).toBe(0);
    expect(await estadoDe(e.id)).toEqual(antes);
  });

  it("solo service_role puede ejecutarla y recalcular_estado", async () => {
    for (const c of [guardiaX, supervisorX, adminX]) {
      expect((await c.rpc("cerrar_vencidas")).error).not.toBeNull();
      expect((await c.rpc("cerrar_vencidas")).error?.message).toMatch(
        /permission denied/i,
      );
      expect(
        (await c.rpc("recalcular_estado", { p_ejecucion_id: randomUUID() }))
          .error?.message,
      ).toMatch(/permission denied/i);
    }
  });

  it("esta programada cada 5 minutos y reaplicar el schedule no duplica el job", () => {
    const sel = `select schedule || '|' || command from cron.job where jobname = 'cerrar-vencidas'`;
    expect(sqlConsulta(sel)).toBe(
      "*/5 * * * *|select public.cerrar_vencidas()",
    );
    sqlConsulta(
      `select cron.schedule('cerrar-vencidas', '*/5 * * * *', $j$select public.cerrar_vencidas()$j$)`,
    );
    expect(
      sqlConsulta(
        `select count(*) from cron.job where jobname = 'cerrar-vencidas'`,
      ),
    ).toBe("1");
  });
});

// ---------------------------------------------------------------------------
describe("desactivar un plan da de baja sus ejecuciones futuras", () => {
  async function ids(plan: string) {
    const r = await servicio
      .from("ronda_ejecucion")
      .select("id")
      .eq("plan_ronda_id", plan);
    return (r.data ?? []).map((x) => x.id as string);
  }

  it("borra las futuras pendientes sin hechos y conserva el historial", async () => {
    await ingreso(guardiaX);
    const futura1 = await crearEjecucion(PLAN_LIBRE, enMin(new Date(), 60));
    const futura2 = await crearEjecucion(PLAN_LIBRE, enMin(new Date(), 600));
    const futuraConEscaneo = await crearEjecucion(
      PLAN_LIBRE,
      enMin(new Date(), 120),
    );
    const pasada = await crearEjecucion(PLAN_LIBRE, enMin(new Date(), -240));
    const enCurso = await crearEjecucion(PLAN_LIBRE, enMin(new Date(), -3));
    const otroPlan = await crearEjecucion(PLAN_ORDEN, enMin(new Date(), 60));
    // Escaneo invalido (lejos): la ejecucion sigue pendiente pero tiene un hecho.
    await escanear(guardiaX, {
      punto: "A",
      norteM: 90,
      dispositivoEn: enMin(futuraConEscaneo.inicio, 1),
      ronda: futuraConEscaneo.id,
    });
    expect((await estadoDe(futuraConEscaneo.id)).estado).toBe("pendiente");
    // Futura que ya no esta pendiente (p. ej. cerrada a mano): tampoco se borra.
    const futuraCompleta = await crearEjecucion(
      PLAN_LIBRE,
      enMin(new Date(), 300),
    );
    sqlAdmin(
      `update public.ronda_ejecucion set estado = 'completa' where id = '${futuraCompleta.id}';`,
    );
    await escanear(guardiaX, {
      punto: "A",
      dispositivoEn: enMin(enCurso.inicio, 1),
      ronda: enCurso.id,
    });
    expect((await estadoDe(enCurso.id)).estado).toBe("en_curso");

    const r = await supervisorX
      .from("plan_ronda")
      .update({ activo: false })
      .eq("id", PLAN_LIBRE)
      .select();
    expect(r.error).toBeNull();
    try {
      const quedan = await ids(PLAN_LIBRE);
      expect(quedan).not.toContain(futura1.id);
      expect(quedan).not.toContain(futura2.id);
      expect(quedan).toContain(futuraConEscaneo.id);
      expect(quedan).toContain(futuraCompleta.id);
      expect(quedan).toContain(pasada.id);
      expect(quedan).toContain(enCurso.id);
      expect(await ids(PLAN_ORDEN)).toContain(otroPlan.id);
    } finally {
      await supervisorX
        .from("plan_ronda")
        .update({ activo: true })
        .eq("id", PLAN_LIBRE);
    }
  });

  it("editar otros campos del plan no borra nada", async () => {
    const f = await crearEjecucion(PLAN_LIBRE, enMin(new Date(), 60));
    await supervisorX
      .from("plan_ronda")
      .update({ nombre: "Renombrado s6" })
      .eq("id", PLAN_LIBRE);
    await supervisorX
      .from("plan_ronda")
      .update({ nombre: "Plan b1" })
      .eq("id", PLAN_LIBRE);
    expect(await ids(PLAN_LIBRE)).toContain(f.id);
  });

  it("escribir activo=true sobre un plan activo no borra nada", async () => {
    const f = await crearEjecucion(PLAN_LIBRE, enMin(new Date(), 60));
    await supervisorX
      .from("plan_ronda")
      .update({ activo: true })
      .eq("id", PLAN_LIBRE);
    expect(await ids(PLAN_LIBRE)).toContain(f.id);
  });

  it("reactivar el plan no borra ni regenera por si solo", async () => {
    await supervisorX
      .from("plan_ronda")
      .update({ activo: false })
      .eq("id", PLAN_LIBRE);
    await supervisorX
      .from("plan_ronda")
      .update({ activo: true })
      .eq("id", PLAN_LIBRE);
    expect(await ids(PLAN_LIBRE)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
describe("RLS de escaneo", () => {
  const propio = "eeeeeeee-0000-0000-0000-0000000006f1";
  const deOtro = "eeeeeeee-0000-0000-0000-0000000006f2";
  const deY = "eeeeeeee-0000-0000-0000-0000000006f3";
  const fila = (id: string, empresa: string, guardia: string) => ({
    id,
    empresa_id: empresa,
    guardia_id: guardia,
    qr_token_leido: "tok-s6-rls",
    dispositivo_en: new Date().toISOString(),
    lat: 0,
    lng: 0,
    precision_m: 1,
    valido: false,
    motivos: ["token_desconocido"],
  });

  beforeEach(async () => {
    const r = await servicio
      .from("escaneo")
      .insert([
        fila(propio, EMPRESA_X, USUARIOS.guardia_x.id),
        fila(deOtro, EMPRESA_X, USUARIOS.supervisor_x.id),
        fila(deY, EMPRESA_Y, USUARIOS.guardia_y.id),
      ]);
    expect(r.error).toBeNull();
  });

  const vistos = async (c: SupabaseClient) =>
    (
      (await c.from("escaneo").select("id").eq("qr_token_leido", "tok-s6-rls"))
        .data ?? []
    )
      .map((x) => x.id as string)
      .sort();

  it("el guardia ve solo sus escaneos", async () => {
    expect(await vistos(guardiaX)).toEqual([propio]);
    expect(await vistos(guardiaY)).toEqual([deY]);
  });
  it("supervisor y admin ven toda su empresa y ninguna otra", async () => {
    expect(await vistos(supervisorX)).toEqual([propio, deOtro].sort());
    expect(await vistos(adminX)).toEqual([propio, deOtro].sort());
    expect(await vistos(supervisorY)).toEqual([deY]);
  });
  it("anon no ve nada", async () => {
    const { createClient } = await import("@supabase/supabase-js");
    const { API_ANON_KEY, API_URL } = await import("./helpers");
    const anon = createClient(API_URL, API_ANON_KEY);
    const r = await anon.from("escaneo").select("id");
    expect(r.data ?? []).toEqual([]);
  });
  it.each([
    ["guardia", () => guardiaX, USUARIOS.guardia_x.id],
    ["supervisor", () => supervisorX, USUARIOS.supervisor_x.id],
    ["admin", () => adminX, USUARIOS.admin_x.id],
  ])("%s no puede INSERT directo", async (_n, cliente, uid) => {
    const r = await cliente()
      .from("escaneo")
      .insert(fila(randomUUID(), EMPRESA_X, uid));
    expect(r.error).not.toBeNull();
  });
  it.each([
    ["guardia", () => guardiaX],
    ["supervisor", () => supervisorX],
    ["admin", () => adminX],
  ])(
    "%s no puede UPDATE ni DELETE (0 filas afectadas)",
    async (_n, cliente) => {
      const u = await cliente()
        .from("escaneo")
        .update({ valido: true })
        .eq("id", propio)
        .select();
      const d = await cliente()
        .from("escaneo")
        .delete()
        .eq("id", propio)
        .select();
      expect(u.data ?? []).toEqual([]);
      expect(d.data ?? []).toEqual([]);
      const f = await servicio
        .from("escaneo")
        .select("valido, motivos")
        .eq("id", propio)
        .single();
      expect(f.data).toEqual({ valido: false, motivos: ["token_desconocido"] });
    },
  );
  it("el trigger bloquea UPDATE y DELETE incluso a service_role", async () => {
    const u = await servicio
      .from("escaneo")
      .update({ valido: true })
      .eq("id", propio);
    const d = await servicio.from("escaneo").delete().eq("id", propio);
    expect(u.error?.code).toBe("42501");
    expect(d.error?.code).toBe("42501");
  });
  it("empresa_id de otra empresa es rechazado por el esquema (FK compuesta)", async () => {
    const r = await servicio
      .from("escaneo")
      .insert(fila(randomUUID(), EMPRESA_Y, USUARIOS.guardia_x.id));
    expect(r.error).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
describe("restricciones de datos de escaneo", () => {
  const base = () => ({
    id: randomUUID(),
    empresa_id: EMPRESA_X,
    guardia_id: USUARIOS.guardia_x.id,
    qr_token_leido: "tok-s6-chk",
    dispositivo_en: new Date().toISOString(),
    lat: 0,
    lng: 0,
    precision_m: 1,
  });
  it("valido con motivos es inconsistente", async () => {
    const r = await servicio
      .from("escaneo")
      .insert({ ...base(), valido: true, motivos: ["fuera_de_radio"] });
    expect(r.error?.code).toBe("23514");
  });
  it("invalido sin motivos es inconsistente", async () => {
    const r = await servicio
      .from("escaneo")
      .insert({ ...base(), valido: false, motivos: [] });
    expect(r.error?.code).toBe("23514");
  });
  it("valido exige ronda y punto", async () => {
    const r = await servicio
      .from("escaneo")
      .insert({ ...base(), valido: true, motivos: [] });
    expect(r.error?.code).toBe("23514");
  });
  it("un punto solo cuenta una vez por ejecucion a nivel de datos", async () => {
    const { id } = await crearEjecucion(PLAN_LIBRE, enMin(new Date(), -3));
    const v = () => ({
      ...base(),
      id: randomUUID(),
      ronda_ejecucion_id: id,
      punto_control_id: PUNTO_ID.A,
      valido: true,
      motivos: [],
    });
    expect((await servicio.from("escaneo").insert(v())).error).toBeNull();
    expect((await servicio.from("escaneo").insert(v())).error?.code).toBe(
      "23505",
    );
  });
  it("coordenadas fuera de rango y precision negativa fallan", async () => {
    const mal = [{ lat: 91 }, { lng: 181 }, { precision_m: -1 }];
    for (const m of mal) {
      const r = await servicio.from("escaneo").insert({
        ...base(),
        valido: false,
        motivos: ["token_desconocido"],
        ...m,
      });
      expect(r.error?.code).toBe("23514");
    }
  });
});

// ---------------------------------------------------------------------------
describe("helpers de acceso centralizados (decision #253)", () => {
  it("es_gestion: supervisor y admin si, guardia no", async () => {
    expect((await guardiaX.rpc("es_gestion")).data).toBe(false);
    expect((await supervisorX.rpc("es_gestion")).data).toBe(true);
    expect((await adminX.rpc("es_gestion")).data).toBe(true);
  });
  it("es_guardia_asignado: solo objetivos asignados de la propia empresa", async () => {
    const q = (c: SupabaseClient, o: string) =>
      c.rpc("es_guardia_asignado", { p_objetivo_id: o });
    expect((await q(guardiaX, OBJ)).data).toBe(true);
    expect((await q(guardiaX, OBJ_NOASIG)).data).toBe(false);
    expect((await q(guardiaX, OBJ_Y)).data).toBe(false);
    expect((await q(guardiaY, OBJ)).data).toBe(false);
    expect((await q(supervisorX, OBJ)).data).toBe(false);
  });
  it("puede_ver_objetivo: asignado o gestion, siempre dentro de la empresa", async () => {
    const q = (c: SupabaseClient, o: string) =>
      c.rpc("puede_ver_objetivo", { p_objetivo_id: o });
    expect((await q(guardiaX, OBJ)).data).toBe(true);
    expect((await q(guardiaX, OBJ_NOASIG)).data).toBe(false);
    expect((await q(supervisorX, OBJ_NOASIG)).data).toBe(true);
    expect((await q(adminX, OBJ_NOASIG)).data).toBe(true);
    expect((await q(supervisorX, OBJ_Y)).data).toBe(false);
    expect((await q(supervisorY, OBJ)).data).toBe(false);
    expect((await q(guardiaY, OBJ_Y)).data).toBe(true);
    expect((await q(guardiaX, randomUUID())).data).toBe(false);
  });
  it("anon no puede ejecutar los helpers", async () => {
    const { createClient } = await import("@supabase/supabase-js");
    const { API_ANON_KEY, API_URL } = await import("./helpers");
    const anon = createClient(API_URL, API_ANON_KEY);
    expect((await anon.rpc("es_gestion")).error).not.toBeNull();
    expect(
      (await anon.rpc("puede_ver_objetivo", { p_objetivo_id: OBJ })).error,
    ).not.toBeNull();
    expect(
      (await anon.rpc("es_guardia_asignado", { p_objetivo_id: OBJ })).error,
    ).not.toBeNull();
  });
});
