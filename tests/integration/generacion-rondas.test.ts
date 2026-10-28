import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { generarEjecuciones } from "@/features/rondas/application/generar-ejecuciones";
import { crearPuertoEjecuciones } from "@/features/rondas/infrastructure/ejecuciones-supabase";

import {
  API_SERVICE_KEY,
  API_URL,
  clienteServicio,
  EMPRESA_X,
} from "./helpers";

// Slice 5 (5.5): generacion con el adaptador real (TS agenda -> insertar_ejecuciones) y la ruta del cron.

const OBJ = "dddddddd-1111-0000-0000-00000000000a";
const OBJ_OTRO = "dddddddd-1111-0000-0000-00000000000b";
const P1 = "eeeeeeee-1111-0000-0000-0000000000a1";
const P2 = "eeeeeeee-1111-0000-0000-0000000000a2";
const P3 = "eeeeeeee-1111-0000-0000-0000000000b1";
const PLAN_2H = "ffffffff-1111-0000-0000-00000000000a";
const PLAN_FIJO = "ffffffff-1111-0000-0000-00000000000b";
const PLAN_INACTIVO = "ffffffff-1111-0000-0000-00000000000c";
const PLAN_OTRO = "ffffffff-1111-0000-0000-00000000000d";
const OBJETIVOS = [OBJ, OBJ_OTRO];

const servicio = clienteServicio();
const puerto = crearPuertoEjecuciones(servicio);
const AHORA = new Date("2026-10-21T03:00:00Z"); // 00:00 en Buenos Aires

const plan = (id: string, objetivo: string, extra = {}) => ({
  id,
  empresa_id: EMPRESA_X,
  objetivo_id: objetivo,
  nombre: id.slice(-1),
  frecuencia: "cada_n_horas",
  cada_n_horas: 2,
  hora_inicio: "08:00",
  hora_fin: null,
  horarios: null,
  ventana_min: 30,
  tolerancia_min: 5,
  orden_obligatorio: false,
  activo: true,
  ...extra,
});

async function limpiar() {
  await servicio.from("ronda_ejecucion").delete().in("objetivo_id", OBJETIVOS);
  await servicio.from("plan_ronda_punto").delete().in("objetivo_id", OBJETIVOS);
  await servicio.from("plan_ronda").delete().in("objetivo_id", OBJETIVOS);
  await servicio.from("punto_control").delete().in("objetivo_id", OBJETIVOS);
  await servicio.from("objetivo").delete().in("id", OBJETIVOS);
}

const contar = async (objetivo: string) => {
  const { count } = await servicio
    .from("ronda_ejecucion")
    .select("id", { count: "exact", head: true })
    .eq("objetivo_id", objetivo);
  return count;
};

beforeAll(async () => {
  await limpiar();
  await servicio.from("objetivo").insert([
    { id: OBJ, empresa_id: EMPRESA_X, nombre: "Gen A" },
    { id: OBJ_OTRO, empresa_id: EMPRESA_X, nombre: "Gen B" },
  ]);
  const base = { empresa_id: EMPRESA_X, lat: -34.6, lng: -58.4, activo: true };
  await servicio.from("punto_control").insert([
    { ...base, id: P1, objetivo_id: OBJ, nombre: "P1" },
    { ...base, id: P2, objetivo_id: OBJ, nombre: "P2" },
    { ...base, id: P3, objetivo_id: OBJ_OTRO, nombre: "P3" },
  ]);
  const r = await servicio.from("plan_ronda").insert([
    plan(PLAN_2H, OBJ),
    plan(PLAN_FIJO, OBJ, {
      frecuencia: "horarios_fijos",
      cada_n_horas: null,
      hora_inicio: null,
      horarios: ["22:00", "02:00"],
    }),
    plan(PLAN_INACTIVO, OBJ, { activo: false }),
    plan(PLAN_OTRO, OBJ_OTRO),
  ]);
  expect(r.error).toBeNull();
  const puntos = [
    [PLAN_2H, P1, 1, OBJ],
    [PLAN_2H, P2, 2, OBJ],
    [PLAN_FIJO, P1, 1, OBJ],
    [PLAN_INACTIVO, P1, 1, OBJ],
    [PLAN_OTRO, P3, 1, OBJ_OTRO],
  ].map(([plan_ronda_id, punto_control_id, orden, objetivo_id]) => ({
    plan_ronda_id,
    punto_control_id,
    orden,
    objetivo_id,
    empresa_id: EMPRESA_X,
  }));
  expect(
    (await servicio.from("plan_ronda_punto").insert(puntos)).error,
  ).toBeNull();
});

afterAll(limpiar);

describe("generarEjecuciones con el adaptador real", () => {
  it("horizonte de 12 h acotado al objetivo: solo planes activos de ese objetivo", async () => {
    const r = await generarEjecuciones(puerto, {
      ahora: AHORA,
      horizonteHoras: 12,
      objetivoId: OBJ,
    });
    // 2 planes activos: cada 2 h (00,02,..,10 AR = 6) + fijos (02:00 AR = 1).
    expect(r).toEqual({ planes: 2, creadas: 7, errores: 0 });
    expect(await contar(OBJ)).toBe(7);
    expect(await contar(OBJ_OTRO)).toBe(0);
    const { data } = await servicio
      .from("ronda_ejecucion")
      .select("plan_ronda_id")
      .eq("plan_ronda_id", PLAN_INACTIVO);
    expect(data).toEqual([]);
  });

  it("ampliar a 24 h solo agrega lo nuevo y regenerar no duplica", async () => {
    const ampliada = await generarEjecuciones(puerto, {
      ahora: AHORA,
      horizonteHoras: 24,
      objetivoId: OBJ,
    });
    expect(ampliada.creadas).toBe(7); // 12 + 2 en total, 7 ya existian
    const repetida = await generarEjecuciones(puerto, {
      ahora: AHORA,
      horizonteHoras: 24,
      objetivoId: OBJ,
    });
    expect(repetida.creadas).toBe(0);
    expect(await contar(OBJ)).toBe(14);
  });

  it("respeta la zona horaria: 22:00 AR = 01:00Z del dia siguiente", async () => {
    const { data } = await servicio
      .from("ronda_ejecucion")
      .select("programada_inicio")
      .eq("plan_ronda_id", PLAN_FIJO)
      .order("programada_inicio");
    expect(
      data?.map((f) => new Date(f.programada_inicio).toISOString()),
    ).toEqual(["2026-10-21T05:00:00.000Z", "2026-10-22T01:00:00.000Z"]);
  });
});

describe("POST /api/cron/ejecuciones", () => {
  const llamar = async (authorization?: string) => {
    process.env.CRON_SECRET = "secreto-de-prueba";
    process.env.SUPABASE_SERVICE_ROLE_KEY = API_SERVICE_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = API_URL;
    const { POST } = await import("@/app/api/cron/ejecuciones/route");
    return POST(
      new Request("http://localhost/api/cron/ejecuciones", {
        method: "POST",
        headers: authorization ? { authorization } : {},
      }),
    );
  };

  it("sin secreto valido responde 401 y no genera nada", async () => {
    const antes = await contar(OBJ_OTRO);
    const r = await llamar("Bearer incorrecto");
    expect(r.status).toBe(401);
    expect(await contar(OBJ_OTRO)).toBe(antes);
  });

  it("con el secreto genera las proximas 24 h de todos los planes activos", async () => {
    const r = await llamar("Bearer secreto-de-prueba");
    expect(r.status).toBe(200);
    const cuerpo = await r.json();
    expect(cuerpo.errores).toBe(0);
    expect(cuerpo.creadas).toBeGreaterThan(0);
    expect(await contar(OBJ_OTRO)).toBeGreaterThan(0);
  });
});
