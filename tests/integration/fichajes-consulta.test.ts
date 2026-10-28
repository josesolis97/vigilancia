import { randomUUID } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { cargarPanelFichajes } from "@/features/fichaje/application/consulta-panel";
import type { FiltrosFichajes } from "@/features/fichaje/domain/panel";

import {
  clientePorUsuario,
  clienteServicio,
  EMPRESA_X,
  EMPRESA_Y,
  sqlAdmin,
  USUARIOS,
} from "./helpers";

// Slice 13b: lectura del panel de fichajes con la sesion del usuario (RLS): filtros, dia local de
// la empresa, cadena de correcciones, turno abierto y paginacion. Sin coordenadas.

const OBJ_A = "bbbbbbbb-0000-0000-0000-0000000013c1"; // X, con coordenadas
const OBJ_B = "bbbbbbbb-0000-0000-0000-0000000013c2"; // X
const OBJ_Y = "bbbbbbbb-0000-0000-0000-0000000013c3"; // Y
const OBJETIVOS = [OBJ_A, OBJ_B, OBJ_Y];
const G1 = USUARIOS.guardia_x.id;
const SUP = USUARIOS.supervisor_x.id;
const AQUI = { lat: -34.6037, lng: -58.3816 };

const servicio = clienteServicio();
let supervisorX: SupabaseClient;
let adminX: SupabaseClient;
let guardiaX: SupabaseClient;
let supervisorY: SupabaseClient;

function filtros(p: Partial<FiltrosFichajes> = {}): FiltrosFichajes {
  return {
    objetivoId: OBJ_A,
    guardiaId: null,
    desde: "2026-10-20",
    hasta: "2026-10-20",
    pagina: 1,
    ...p,
  };
}

type Ev = {
  id?: string;
  tipo: "ingreso" | "egreso";
  en: string; // ISO UTC
  objetivo?: string;
  guardia?: string;
  empresa?: string;
  corrigeA?: string;
  motivo?: string;
  fuera?: boolean;
  registradoPor?: string;
};

async function insertar(eventos: Ev[]) {
  const filas = eventos.map((e) => ({
    id: e.id ?? randomUUID(),
    empresa_id: e.empresa ?? EMPRESA_X,
    guardia_id: e.guardia ?? G1,
    objetivo_id: e.objetivo ?? OBJ_A,
    tipo: e.tipo,
    dispositivo_en: e.en,
    lat: AQUI.lat,
    lng: AQUI.lng,
    precision_m: 8,
    fuera_de_zona: e.fuera ?? false,
    precision_baja: false,
    corrige_a: e.corrigeA ?? null,
    motivo_correccion: e.motivo ?? null,
    registrado_por: e.registradoPor ?? e.guardia ?? G1,
  }));
  const { error } = await servicio.from("fichaje").insert(filas);
  expect(error).toBeNull();
  return filas.map((f) => f.id);
}

function limpiar() {
  const ids = OBJETIVOS.map((o) => `'${o}'`).join(",");
  sqlAdmin(`delete from public.fichaje where objetivo_id in (${ids});`);
}

beforeAll(async () => {
  limpiar();
  await servicio.from("objetivo").delete().in("id", OBJETIVOS);
  const { error } = await servicio.from("objetivo").insert([
    {
      id: OBJ_A,
      empresa_id: EMPRESA_X,
      nombre: "Obj Consulta A",
      lat: AQUI.lat,
      lng: AQUI.lng,
      radio_m: 100,
      activo: true,
    },
    {
      id: OBJ_B,
      empresa_id: EMPRESA_X,
      nombre: "Obj Consulta B",
      lat: null,
      lng: null,
      radio_m: 100,
      activo: true,
    },
    {
      id: OBJ_Y,
      empresa_id: EMPRESA_Y,
      nombre: "Obj Consulta Y",
      lat: null,
      lng: null,
      radio_m: 100,
      activo: true,
    },
  ]);
  expect(error).toBeNull();
  [supervisorX, adminX, guardiaX, supervisorY] = await Promise.all([
    clientePorUsuario("supervisor_x"),
    clientePorUsuario("admin_x"),
    clientePorUsuario("guardia_x"),
    clientePorUsuario("supervisor_y"),
  ]);
});

beforeEach(() => limpiar());

afterAll(async () => {
  limpiar();
  await servicio.from("objetivo").delete().in("id", OBJETIVOS);
});

// 2026-10-20 en AR (UTC-3): 08:00 AR = 11:00Z, 16:00 AR = 19:00Z
const D = (hora: string, dia = "20") => `2026-10-${dia}T${hora}:00.000Z`;

describe("cargarPanelFichajes", () => {
  it("arma el turno con guardia, objetivo, duracion, distancia y precision (sin coordenadas)", async () => {
    await insertar([
      { tipo: "ingreso", en: D("11:00") },
      { tipo: "egreso", en: D("19:30"), fuera: true },
    ]);
    const r = await cargarPanelFichajes(supervisorX, filtros());
    expect(r.pagina.total).toBe(1);
    const t = r.pagina.items[0];
    expect(t).toMatchObject({
      guardiaId: G1,
      objetivo: "Obj Consulta A",
      estado: "cerrado",
      duracionMin: 510,
      fueraDeZona: true,
    });
    expect(t.guardia).toEqual(expect.any(String));
    expect(t.ingreso).toMatchObject({
      precisionM: 8,
      radioM: 100,
      distanciaM: 0,
    });
    const json = JSON.stringify(r);
    expect(json).not.toMatch(/"lat"|"lng"|"latitud"|"longitud"/);
    expect(json).not.toContain(String(AQUI.lat));
    expect(r.tz).toBe("America/Argentina/Buenos_Aires");
  });

  it("lista los objetivos y guardias de la empresa para los filtros", async () => {
    const r = await cargarPanelFichajes(
      supervisorX,
      filtros({ objetivoId: null }),
    );
    expect(r.objetivos.map((o) => o.nombre)).toEqual(
      expect.arrayContaining(["Obj Consulta A", "Obj Consulta B"]),
    );
    expect(r.objetivos.map((o) => o.nombre)).not.toContain("Obj Consulta Y");
    expect(r.guardias.map((g) => g.id)).toContain(G1);
    expect(r.guardias.map((g) => g.id)).not.toContain(SUP);
    expect(r.guardias.map((g) => g.id)).not.toContain(USUARIOS.guardia_y.id);
  });

  it("filtra por objetivo y por guardia", async () => {
    await insertar([
      { tipo: "ingreso", en: D("11:00"), objetivo: OBJ_A },
      { tipo: "egreso", en: D("12:00"), objetivo: OBJ_A },
      { tipo: "ingreso", en: D("13:00"), objetivo: OBJ_B },
      { tipo: "egreso", en: D("14:00"), objetivo: OBJ_B },
    ]);
    const todos = await cargarPanelFichajes(
      supervisorX,
      filtros({ objetivoId: null }),
    );
    expect(
      todos.pagina.items.filter((t) => [OBJ_A, OBJ_B].includes(t.objetivoId)),
    ).toHaveLength(2);
    const soloB = await cargarPanelFichajes(
      supervisorX,
      filtros({ objetivoId: OBJ_B }),
    );
    expect(soloB.pagina.items.map((t) => t.objetivoId)).toEqual([OBJ_B]);
    const otroGuardia = await cargarPanelFichajes(
      supervisorX,
      filtros({ objetivoId: null, guardiaId: randomUUID() }),
    );
    expect(otroGuardia.pagina.total).toBe(0);
    const delGuardia = await cargarPanelFichajes(
      supervisorX,
      filtros({ objetivoId: OBJ_A, guardiaId: G1 }),
    );
    expect(delGuardia.pagina.total).toBe(1);
  });

  it("el dia es el LOCAL de la empresa: 23:30 AR pertenece a ese dia, no al siguiente", async () => {
    await insertar([
      { tipo: "ingreso", en: "2026-10-21T02:30:00.000Z" }, // 23:30 AR del 20
      { tipo: "egreso", en: "2026-10-21T10:00:00.000Z" }, // 07:00 AR del 21
      {
        tipo: "ingreso",
        en: "2026-10-21T03:10:00.000Z",
        guardia: USUARIOS.supervisor_x.id,
      },
    ]);
    const d20 = await cargarPanelFichajes(
      supervisorX,
      filtros({ desde: "2026-10-20", hasta: "2026-10-20" }),
    );
    expect(d20.pagina.items.map((t) => t.ingreso?.instante)).toEqual([
      "2026-10-21T02:30:00.000Z",
    ]);
    // El egreso del turno nocturno cae el dia 21, pero el turno es del dia 20 y viene completo.
    expect(d20.pagina.items[0]).toMatchObject({
      estado: "cerrado",
      duracionMin: 450,
    });
    const d21 = await cargarPanelFichajes(
      supervisorX,
      filtros({ desde: "2026-10-21", hasta: "2026-10-21" }),
    );
    // 00:10 AR del 21 (supervisor_x fichando de prueba) es del dia 21; el turno nocturno no.
    expect(d21.pagina.items.map((t) => t.guardiaId)).toEqual([
      USUARIOS.supervisor_x.id,
    ]);
  });

  it("limites del rango: 00:00 AR entra, 23:59 AR entra, 00:00 del dia siguiente no", async () => {
    await insertar([
      { tipo: "ingreso", en: "2026-10-20T03:00:00.000Z", objetivo: OBJ_A }, // 00:00 AR 20
      { tipo: "egreso", en: "2026-10-20T04:00:00.000Z", objetivo: OBJ_A },
      { tipo: "ingreso", en: "2026-10-21T02:59:00.000Z", objetivo: OBJ_A }, // 23:59 AR 20
      { tipo: "egreso", en: "2026-10-21T03:30:00.000Z", objetivo: OBJ_A },
      { tipo: "ingreso", en: "2026-10-21T03:00:00.000Z", objetivo: OBJ_B }, // 00:00 AR 21 (fuera)
    ]);
    const r = await cargarPanelFichajes(
      supervisorX,
      filtros({ objetivoId: null }),
    );
    const mios = r.pagina.items.filter((t) =>
      [OBJ_A, OBJ_B].includes(t.objetivoId),
    );
    expect(mios.map((t) => t.objetivoId).sort()).toEqual([OBJ_A, OBJ_A]);
  });

  it("marca como abierto solo el turno que el servidor considera abierto", async () => {
    await insertar([
      { tipo: "ingreso", en: D("08:00") },
      { tipo: "egreso", en: D("09:00") },
      {
        id: "dddddddd-0000-0000-0000-0000000013c1",
        tipo: "ingreso",
        en: D("20:00"),
      },
    ]);
    const r = await cargarPanelFichajes(supervisorX, filtros());
    expect(r.pagina.items.map((t) => t.estado)).toEqual(["abierto", "cerrado"]);
  });

  it("un ingreso viejo sin egreso que ya no es el turno vigente queda 'sin egreso'", async () => {
    await insertar([
      { tipo: "ingreso", en: D("08:00") },
      { tipo: "ingreso", en: D("20:00") },
    ]);
    const r = await cargarPanelFichajes(supervisorX, filtros());
    expect(r.pagina.items.map((t) => t.estado)).toEqual([
      "abierto",
      "sin_egreso",
    ]);
  });

  it("muestra la version corregida con el original y la cadena, aunque el original quede fuera del rango", async () => {
    const [ing] = await insertar([
      { tipo: "ingreso", en: "2026-10-19T14:00:00.000Z" },
    ]);
    const [cor] = await insertar([
      {
        tipo: "ingreso",
        en: D("11:00"),
        corrigeA: ing,
        motivo: "Se corrigio el reloj",
        registradoPor: SUP,
      },
    ]);
    await insertar([{ tipo: "egreso", en: D("19:00") }]);
    const r = await cargarPanelFichajes(supervisorX, filtros());
    expect(r.pagina.total).toBe(1);
    const t = r.pagina.items[0];
    expect(t.ingreso).toMatchObject({
      id: cor,
      corregido: true,
      original: { tipo: "ingreso", instante: "2026-10-19T14:00:00.000Z" },
    });
    expect(t.ingreso?.versiones.map((v) => v.id)).toEqual([ing, cor]);
    expect(t.ingreso?.versiones[1]).toMatchObject({
      motivo: "Se corrigio el reloj",
      registradoPor: expect.stringContaining("Supervisor"),
    });
    expect(t.corregido).toBe(true);
    expect(t.duracionMin).toBe(480);
  });

  it("una correccion que mueve el evento fuera del rango lo saca de ese dia (y lo pone en el nuevo)", async () => {
    const [ing] = await insertar([{ tipo: "ingreso", en: D("11:00") }]);
    await insertar([
      {
        tipo: "ingreso",
        en: D("11:00", "25"),
        corrigeA: ing,
        motivo: "Fecha mal cargada",
        registradoPor: SUP,
      },
    ]);
    const original = await cargarPanelFichajes(supervisorX, filtros());
    expect(original.pagina.total).toBe(0);
    const nuevo = await cargarPanelFichajes(
      supervisorX,
      filtros({ desde: "2026-10-25", hasta: "2026-10-25" }),
    );
    expect(nuevo.pagina.total).toBe(1);
    expect(nuevo.pagina.items[0].ingreso).toMatchObject({
      corregido: true,
      original: { instante: D("11:00") },
    });
  });

  it("el dia se calcula en la zona horaria de la empresa", async () => {
    // 2026-10-19T19:00Z = 16:00 del 19 en AR, pero 00:30 del 20 en Kolkata (+05:30).
    await insertar([
      { tipo: "ingreso", en: "2026-10-19T19:00:00.000Z" },
      { tipo: "egreso", en: "2026-10-19T20:00:00.000Z" },
    ]);
    const enAr = await cargarPanelFichajes(supervisorX, filtros());
    expect(enAr.pagina.total).toBe(0);
    await servicio
      .from("empresa")
      .update({ tz: "Asia/Kolkata" })
      .eq("id", EMPRESA_X);
    try {
      const enIndia = await cargarPanelFichajes(supervisorX, filtros());
      expect(enIndia.tz).toBe("Asia/Kolkata");
      expect(enIndia.pagina.total).toBe(1);
    } finally {
      await servicio
        .from("empresa")
        .update({ tz: "America/Argentina/Buenos_Aires" })
        .eq("id", EMPRESA_X);
    }
  });

  it("el admin tambien lee el panel", async () => {
    await insertar([
      { tipo: "ingreso", en: D("11:00") },
      { tipo: "egreso", en: D("12:00") },
    ]);
    const r = await cargarPanelFichajes(adminX, filtros());
    expect(r.pagina.total).toBe(1);
  });

  it("el guardia (aunque sea el suyo) y otra empresa no ven nada", async () => {
    await insertar([
      { tipo: "ingreso", en: D("11:00") },
      { tipo: "egreso", en: D("12:00") },
    ]);
    expect((await cargarPanelFichajes(guardiaX, filtros())).pagina.total).toBe(
      0,
    );
    expect(
      (await cargarPanelFichajes(supervisorY, filtros())).pagina.total,
    ).toBe(0);
    expect(
      (await cargarPanelFichajes(supervisorY, filtros({ objetivoId: OBJ_Y })))
        .pagina.total,
    ).toBe(0);
  });

  it("pagina de a 20, del mas reciente al mas antiguo", async () => {
    const eventos: Ev[] = [];
    for (let i = 0; i < 45; i++) {
      const base = Date.parse("2026-10-20T03:00:00.000Z") + i * 30 * 60_000;
      eventos.push({ tipo: "ingreso", en: new Date(base).toISOString() });
      eventos.push({
        tipo: "egreso",
        en: new Date(base + 10 * 60_000).toISOString(),
      });
    }
    await insertar(eventos);
    const p1 = await cargarPanelFichajes(supervisorX, filtros());
    expect(p1.pagina).toMatchObject({ total: 45, paginas: 3, pagina: 1 });
    expect(p1.pagina.items).toHaveLength(20);
    const p3 = await cargarPanelFichajes(supervisorX, filtros({ pagina: 3 }));
    expect(p3.pagina.items).toHaveLength(5);
    const inicios = p1.pagina.items.map((t) => Date.parse(t.ingreso!.instante));
    expect(inicios).toEqual([...inicios].sort((a, b) => b - a));
    // Sin repetidos entre paginas
    const p2 = await cargarPanelFichajes(supervisorX, filtros({ pagina: 2 }));
    const ids = [
      ...p1.pagina.items,
      ...p2.pagina.items,
      ...p3.pagina.items,
    ].map((t) => t.clave);
    expect(new Set(ids).size).toBe(45);
  });

  it("sin fichajes devuelve una pagina vacia", async () => {
    const r = await cargarPanelFichajes(supervisorX, filtros());
    expect(r.pagina).toEqual({ items: [], pagina: 1, paginas: 1, total: 0 });
  });
});
