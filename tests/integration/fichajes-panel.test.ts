import { randomUUID } from "node:crypto";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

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
import {
  clienteDe,
  crearUsuarioTemporal,
  purgarTemporales,
} from "./usuarios-helpers";

// Slice 13b: panel de fichajes. Correccion con motivo (cadena lineal), turno abierto coherente
// con las correcciones y la vista panel_fichajes (solo gestion, sin coordenadas).

const OBJ = "bbbbbbbb-0000-0000-0000-0000000013b1"; // X, con coordenadas, radio 100
const OBJ_SIN_COORD = "bbbbbbbb-0000-0000-0000-0000000013b2"; // X, sin coordenadas
const OBJ_Y = "bbbbbbbb-0000-0000-0000-0000000013b3"; // Y
const OBJETIVOS = [OBJ, OBJ_SIN_COORD, OBJ_Y];

const AQUI = { p_lat: -34.6037, p_lng: -58.3816 };
const A_500M = { p_lat: -34.5992034, p_lng: -58.3816 };

const servicio = clienteServicio();
let guardiaX: SupabaseClient;
let supervisorX: SupabaseClient;
let adminX: SupabaseClient;
let supervisorY: SupabaseClient;
let guardiaY: SupabaseClient;

const hace = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

function args(tipo: "ingreso" | "egreso", extra: Record<string, unknown> = {}) {
  return {
    p_id: randomUUID(),
    p_objetivo_id: OBJ,
    p_tipo: tipo,
    ...AQUI,
    p_precision_m: 10,
    p_dispositivo_en: new Date().toISOString(),
    ...extra,
  };
}

const fichar = (c: SupabaseClient, a: ReturnType<typeof args>) =>
  c.rpc("registrar_fichaje", a);

function corregir(
  c: SupabaseClient,
  corrigeA: string,
  extra: Record<string, unknown> = {},
) {
  return c.rpc("corregir_fichaje", {
    p_id: randomUUID(),
    p_corrige_a: corrigeA,
    p_tipo: "ingreso",
    p_dispositivo_en: hace(30),
    p_motivo: "Se olvido de fichar a horario",
    ...extra,
  });
}

function limpiar() {
  const ids = OBJETIVOS.map((o) => `'${o}'`).join(",");
  sqlAdmin(`delete from public.fichaje where objetivo_id in (${ids});`);
}

beforeAll(async () => {
  limpiar();
  await servicio
    .from("asignacion_objetivo")
    .delete()
    .in("objetivo_id", OBJETIVOS);
  await servicio.from("objetivo").delete().in("id", OBJETIVOS);
  const { error } = await servicio.from("objetivo").insert([
    {
      id: OBJ,
      empresa_id: EMPRESA_X,
      nombre: "Obj Panel 13b",
      lat: AQUI.p_lat,
      lng: AQUI.p_lng,
      radio_m: 100,
      activo: true,
    },
    {
      id: OBJ_SIN_COORD,
      empresa_id: EMPRESA_X,
      nombre: "Obj Sin Coord 13b",
      lat: null,
      lng: null,
      radio_m: 100,
      activo: true,
    },
    {
      id: OBJ_Y,
      empresa_id: EMPRESA_Y,
      nombre: "Obj Y 13b",
      lat: null,
      lng: null,
      radio_m: 100,
      activo: true,
    },
  ]);
  expect(error).toBeNull();
  await servicio.from("asignacion_objetivo").insert([
    {
      guardia_id: USUARIOS.guardia_x.id,
      objetivo_id: OBJ,
      empresa_id: EMPRESA_X,
    },
    {
      guardia_id: USUARIOS.guardia_x.id,
      objetivo_id: OBJ_SIN_COORD,
      empresa_id: EMPRESA_X,
    },
    {
      guardia_id: USUARIOS.guardia_y.id,
      objetivo_id: OBJ_Y,
      empresa_id: EMPRESA_Y,
    },
  ]);
  [guardiaX, supervisorX, adminX, supervisorY, guardiaY] = await Promise.all([
    clientePorUsuario("guardia_x"),
    clientePorUsuario("supervisor_x"),
    clientePorUsuario("admin_x"),
    clientePorUsuario("supervisor_y"),
    clientePorUsuario("guardia_y"),
  ]);
});

beforeEach(() => limpiar());

afterAll(async () => {
  limpiar();
  await servicio
    .from("asignacion_objetivo")
    .delete()
    .in("objetivo_id", OBJETIVOS);
  await servicio.from("objetivo").delete().in("id", OBJETIVOS);
  purgarTemporales();
});

async function filasDe(guardiaId: string) {
  const r = await servicio
    .from("fichaje")
    .select("*")
    .eq("guardia_id", guardiaId);
  return r.data ?? [];
}

describe("corregir_fichaje con motivo (R3.6)", () => {
  async function conIngreso() {
    const a = args("ingreso", { p_dispositivo_en: hace(120) });
    expect((await fichar(guardiaX, a)).error).toBeNull();
    return a.p_id;
  }

  it("guarda el motivo recortado, quien corrigio y deja el original intacto", async () => {
    const original = await conIngreso();
    const id = randomUUID();
    const r = await corregir(supervisorX, original, {
      p_id: id,
      p_motivo: "  Llego antes y el celular no tenia senal  ",
      p_dispositivo_en: hace(100),
    });
    expect(r.error).toBeNull();
    expect(r.data).toMatchObject({
      id,
      corrige_a: original,
      tipo: "ingreso",
      motivo_correccion: "Llego antes y el celular no tenia senal",
      registrado_por: USUARIOS.supervisor_x.id,
      guardia_id: USUARIOS.guardia_x.id,
    });
    const filas = await filasDe(USUARIOS.guardia_x.id);
    expect(filas).toHaveLength(2);
    const orig = filas.find((f) => f.id === original)!;
    expect(orig.motivo_correccion).toBeNull();
    expect(orig.corrige_a).toBeNull();
  });

  it.each([
    ["sin motivo", null],
    ["vacio", ""],
    ["solo espacios", "     "],
    ["demasiado corto", "ok"],
    ["demasiado largo", "x".repeat(501)],
  ])("rechaza un motivo %s", async (_n, motivo) => {
    const original = await conIngreso();
    const r = await corregir(supervisorX, original, { p_motivo: motivo });
    expect(r.error?.code).toBe("22023");
    expect(await filasDe(USUARIOS.guardia_x.id)).toHaveLength(1);
  });

  it("acepta un motivo de exactamente 3 y de exactamente 500 caracteres", async () => {
    const original = await conIngreso();
    const r1 = await corregir(supervisorX, original, { p_motivo: "abc" });
    expect(r1.error).toBeNull();
    const r2 = await corregir(supervisorX, r1.data.id, {
      p_motivo: "x".repeat(500),
      p_dispositivo_en: hace(90),
    });
    expect(r2.error).toBeNull();
  });

  it("la firma anterior (sin motivo) ya no existe", async () => {
    const original = await conIngreso();
    const r = await supervisorX.rpc("corregir_fichaje", {
      p_id: randomUUID(),
      p_corrige_a: original,
      p_tipo: "egreso",
      p_dispositivo_en: hace(10),
    });
    expect(r.error).not.toBeNull();
    expect(await filasDe(USUARIOS.guardia_x.id)).toHaveLength(1);
  });

  it("es idempotente por UUID", async () => {
    const original = await conIngreso();
    const p = {
      p_id: randomUUID(),
      p_corrige_a: original,
      p_tipo: "ingreso",
      p_dispositivo_en: hace(100),
      p_motivo: "Correccion unica",
    };
    expect((await supervisorX.rpc("corregir_fichaje", p)).error).toBeNull();
    expect((await supervisorX.rpc("corregir_fichaje", p)).error).toBeNull();
    expect(await filasDe(USUARIOS.guardia_x.id)).toHaveLength(2);
  });

  it("la cadena es lineal: un fichaje ya corregido no se corrige de nuevo, se corrige la version vigente", async () => {
    const original = await conIngreso();
    const primera = await corregir(supervisorX, original);
    expect(primera.error).toBeNull();
    const otra = await corregir(adminX, original, { p_motivo: "Otro intento" });
    expect(otra.error?.message).toMatch(/fichaje_ya_corregido/);
    expect(otra.error?.code).toBe("23505");
    const sobreVigente = await corregir(adminX, primera.data.id, {
      p_motivo: "Segunda correccion",
      p_dispositivo_en: hace(60),
    });
    expect(sobreVigente.error).toBeNull();
    expect(await filasDe(USUARIOS.guardia_x.id)).toHaveLength(3);
  });

  it("una fecha futura se rechaza; 4 minutos hacia adelante se tolera (reloj)", async () => {
    const original = await conIngreso();
    const futura = await corregir(supervisorX, original, {
      p_dispositivo_en: new Date(Date.now() + 10 * 60_000).toISOString(),
    });
    expect(futura.error?.message).toMatch(/fecha_futura/);
    const tolerada = await corregir(supervisorX, original, {
      p_dispositivo_en: new Date(Date.now() + 4 * 60_000).toISOString(),
    });
    expect(tolerada.error).toBeNull();
  });

  it("guardia, supervisor de otra empresa y fichaje inexistente se rechazan", async () => {
    const original = await conIngreso();
    expect((await corregir(guardiaX, original)).error).not.toBeNull();
    expect((await corregir(supervisorY, original)).error).not.toBeNull();
    expect((await corregir(supervisorX, randomUUID())).error).not.toBeNull();
    expect(await filasDe(USUARIOS.guardia_x.id)).toHaveLength(1);
  });

  it("un supervisor desactivado con token vivo no puede corregir", async () => {
    const original = await conIngreso();
    const sup = await crearUsuarioTemporal({
      empresaId: EMPRESA_X,
      rol: "supervisor",
    });
    const cliente = await clienteDe(sup);
    await servicio.from("perfil").update({ activo: false }).eq("id", sup.id);
    expect((await corregir(cliente, original)).error).not.toBeNull();
    expect(await filasDe(USUARIOS.guardia_x.id)).toHaveLength(1);
  });

  it("un p_id que ya pertenece a otro fichaje no se reutiliza", async () => {
    const original = await conIngreso();
    const egreso = await fichar(guardiaX, args("egreso"));
    expect(egreso.error).toBeNull();
    // El egreso no es una correccion de 'original': no puede devolverse como si lo fuera.
    const r = await corregir(supervisorX, original, { p_id: egreso.data.id });
    expect(r.error).not.toBeNull();
    expect(await filasDe(USUARIOS.guardia_x.id)).toHaveLength(2);
  });

  it("la base impone el motivo y la cadena lineal aun fuera del RPC", async () => {
    const original = await conIngreso();
    const base = {
      empresa_id: EMPRESA_X,
      guardia_id: USUARIOS.guardia_x.id,
      objetivo_id: OBJ,
      tipo: "ingreso",
      dispositivo_en: hace(100),
      lat: AQUI.p_lat,
      lng: AQUI.p_lng,
      precision_m: 5,
      registrado_por: USUARIOS.supervisor_x.id,
    };
    const sinMotivo = await servicio
      .from("fichaje")
      .insert({ ...base, id: randomUUID(), corrige_a: original });
    expect(sinMotivo.error?.code).toBe("23514");
    const motivoEnRaiz = await servicio.from("fichaje").insert({
      ...base,
      id: randomUUID(),
      motivo_correccion: "no corresponde",
    });
    expect(motivoEnRaiz.error?.code).toBe("23514");
    const ok = await servicio.from("fichaje").insert({
      ...base,
      id: randomUUID(),
      corrige_a: original,
      motivo_correccion: "valida",
    });
    expect(ok.error).toBeNull();
    const doble = await servicio.from("fichaje").insert({
      ...base,
      id: randomUUID(),
      corrige_a: original,
      motivo_correccion: "segunda sobre el mismo",
    });
    expect(doble.error?.code).toBe("23505");
  });

  it("los hechos siguen siendo inmutables", async () => {
    const original = await conIngreso();
    const r = await servicio
      .from("fichaje")
      .update({ motivo_correccion: "tocado" })
      .eq("id", original);
    expect(r.error).not.toBeNull();
    const d = await servicio.from("fichaje").delete().eq("id", original);
    expect(d.error).not.toBeNull();
  });
});

describe("el turno abierto respeta las correcciones", () => {
  it("corregir la hora de un turno ya cerrado no deja al guardia con un turno abierto", async () => {
    const ing = args("ingreso", { p_dispositivo_en: hace(240) });
    await fichar(guardiaX, ing);
    await fichar(guardiaX, args("egreso", { p_dispositivo_en: hace(120) }));
    expect(
      (await guardiaX.from("turno_abierto").select("*")).data,
    ).toHaveLength(0);

    const c = await corregir(supervisorX, ing.p_id, {
      p_dispositivo_en: hace(250),
    });
    expect(c.error).toBeNull();

    expect(
      (await guardiaX.from("turno_abierto").select("*")).data,
    ).toHaveLength(0);
    // Puede iniciar un turno nuevo (antes quedaba bloqueado por 'turno_ya_abierto').
    expect((await fichar(guardiaX, args("ingreso"))).error).toBeNull();
  });

  it("corregir el ingreso de un turno abierto lo mantiene abierto con la version vigente", async () => {
    const ing = args("ingreso", { p_dispositivo_en: hace(240) });
    await fichar(guardiaX, ing);
    const c = await corregir(supervisorX, ing.p_id, {
      p_dispositivo_en: hace(200),
    });
    const turno = await guardiaX.from("turno_abierto").select("*");
    expect(turno.data).toHaveLength(1);
    expect(turno.data![0]).toMatchObject({
      objetivo_id: OBJ,
      fichaje_id: c.data.id,
    });
    // Y puede cerrarlo con un egreso.
    expect((await fichar(guardiaX, args("egreso"))).error).toBeNull();
    expect(
      (await guardiaX.from("turno_abierto").select("*")).data,
    ).toHaveLength(0);
  });

  it("el desde del turno abierto corregido es el instante corregido", async () => {
    const ing = args("ingreso", { p_dispositivo_en: hace(240) });
    await fichar(guardiaX, ing);
    const corregido = hace(200);
    await corregir(supervisorX, ing.p_id, { p_dispositivo_en: corregido });
    const turno = await guardiaX.from("turno_abierto").select("desde");
    expect(new Date(turno.data![0].desde).getTime()).toBe(
      new Date(corregido).getTime(),
    );
  });

  it("corregir un ingreso viejo no abre un turno: el estado lo define el ultimo fichaje original", async () => {
    const t1 = args("ingreso", { p_dispositivo_en: hace(500) });
    await fichar(guardiaX, t1);
    await fichar(guardiaX, args("egreso", { p_dispositivo_en: hace(450) }));
    const t2 = args("ingreso", { p_dispositivo_en: hace(300) });
    await fichar(guardiaX, t2);
    // Corregir el PRIMER ingreso (cerrado) no cambia que el guardia sigue en el turno 2.
    const c = await corregir(supervisorX, t1.p_id, {
      p_dispositivo_en: hace(510),
    });
    expect(c.error).toBeNull();
    const turno = await guardiaX.from("turno_abierto").select("*");
    expect(turno.data).toHaveLength(1);
    expect(turno.data![0].fichaje_id).toBe(t2.p_id);
  });

  it("convertir el ingreso en egreso (correccion) cierra el turno", async () => {
    const ing = args("ingreso", { p_dispositivo_en: hace(60) });
    await fichar(guardiaX, ing);
    await corregir(supervisorX, ing.p_id, {
      p_tipo: "egreso",
      p_dispositivo_en: hace(30),
    });
    expect(
      (await guardiaX.from("turno_abierto").select("*")).data,
    ).toHaveLength(0);
  });
});

describe("panel_fichajes: solo gestion, sin coordenadas", () => {
  it("el supervisor y el admin ven los fichajes de su empresa con nombres, distancia y precision", async () => {
    await fichar(guardiaX, args("ingreso", { ...A_500M, p_precision_m: 12 }));
    for (const c of [supervisorX, adminX]) {
      const { data, error } = await c
        .from("panel_fichajes")
        .select("*")
        .eq("objetivo_id", OBJ);
      expect(error).toBeNull();
      expect(data).toHaveLength(1);
      expect(data![0]).toMatchObject({
        empresa_id: EMPRESA_X,
        guardia_nombre: expect.any(String),
        objetivo_nombre: "Obj Panel 13b",
        tipo: "ingreso",
        fuera_de_zona: true,
        precision_m: 12,
        radio_m: 100,
        corrige_a: null,
        motivo_correccion: null,
      });
      expect(data![0].distancia_m).toBeGreaterThan(480);
      expect(data![0].distancia_m).toBeLessThan(520);
      expect(Number.isInteger(data![0].distancia_m)).toBe(true);
    }
  });

  it("nunca expone latitud ni longitud", async () => {
    await fichar(guardiaX, args("ingreso"));
    const { data } = await supervisorX
      .from("panel_fichajes")
      .select("*")
      .eq("objetivo_id", OBJ);
    const claves = Object.keys(data![0]);
    expect(claves).not.toContain("lat");
    expect(claves).not.toContain("lng");
    const pedido = await supervisorX.from("panel_fichajes").select("lat");
    expect(pedido.error).not.toBeNull();
  });

  it("sin coordenadas en el objetivo la distancia es nula", async () => {
    await fichar(guardiaX, args("ingreso", { p_objetivo_id: OBJ_SIN_COORD }));
    const { data } = await supervisorX
      .from("panel_fichajes")
      .select("distancia_m, radio_m")
      .eq("objetivo_id", OBJ_SIN_COORD);
    expect(data).toHaveLength(1);
    expect(data![0].distancia_m).toBeNull();
  });

  it("muestra la correccion con motivo y quien la hizo", async () => {
    const ing = args("ingreso", { p_dispositivo_en: hace(200) });
    await fichar(guardiaX, ing);
    const c = await corregir(supervisorX, ing.p_id, {
      p_motivo: "Error de reloj",
      p_dispositivo_en: hace(190),
    });
    const { data } = await adminX
      .from("panel_fichajes")
      .select("*")
      .eq("id", c.data.id)
      .single();
    expect(data).toMatchObject({
      corrige_a: ing.p_id,
      motivo_correccion: "Error de reloj",
      registrado_por_nombre: expect.stringContaining("Supervisor"),
    });
  });

  it("el guardia (aunque sea el suyo), otra empresa y el anonimo no ven nada", async () => {
    await fichar(guardiaX, args("ingreso"));
    const propio = await guardiaX.from("panel_fichajes").select("*");
    expect(propio.data ?? []).toHaveLength(0);
    const otra = await supervisorY
      .from("panel_fichajes")
      .select("*")
      .eq("objetivo_id", OBJ);
    expect(otra.data ?? []).toHaveLength(0);
    const otraG = await guardiaY.from("panel_fichajes").select("*");
    expect(otraG.data ?? []).toHaveLength(0);
    const anonimo = clientePorAnon();
    const r = await anonimo.from("panel_fichajes").select("*");
    expect(r.error).not.toBeNull();
  });

  it("un supervisor desactivado con token vivo deja de ver el panel", async () => {
    await fichar(guardiaX, args("ingreso"));
    const sup = await crearUsuarioTemporal({
      empresaId: EMPRESA_X,
      rol: "supervisor",
    });
    const cliente = await clienteDe(sup);
    expect(
      ((await cliente.from("panel_fichajes").select("id")).data ?? []).length,
    ).toBeGreaterThan(0);
    await servicio.from("perfil").update({ activo: false }).eq("id", sup.id);
    expect(
      (await cliente.from("panel_fichajes").select("id")).data ?? [],
    ).toHaveLength(0);
  });
});

function clientePorAnon() {
  return createClient(API_URL, API_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
