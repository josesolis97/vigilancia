import { randomUUID } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

import {
  clientePorUsuario,
  clienteServicio,
  EMPRESA_X,
  sqlAdmin,
  USUARIOS,
} from "./helpers";

// Slice 8 (8.5, R6.4): la cola offline reenvia con el MISMO UUID cuando la respuesta se perdio.
// Para fichaje, escaneo, novedad y adjunto: dos envios = 1 fila y el 2do responde ok con el
// mismo resultado, aunque el reenvio llegue con otros datos de captura o cuando el estado ya
// cambio (turno cerrado, tipo desactivado, ronda completa) o en paralelo (dos pestanas).

const OBJ = "bbbbbbbb-0000-0000-0000-0000000009a1";
const PLAN = "cccccccc-0000-0000-0000-0000000009b1";
const PUNTO = "dddddddd-0000-0000-0000-0000000009c1";
const TIPO = "eeeeeeee-0000-0000-0000-0000000009e1";
const TOKEN = "tok-s8-idem";
const MIN = 60_000;

const servicio = clienteServicio();
let guardiaX: SupabaseClient;
let guardiaY: SupabaseClient;

const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9]);
let subidos: string[] = [];

function limpiar() {
  sqlAdmin(`
    delete from public.novedad_adjunto where novedad_id in (select id from public.novedad where objetivo_id = '${OBJ}');
    delete from public.novedad where objetivo_id = '${OBJ}';
    delete from public.escaneo where qr_token_leido = '${TOKEN}';
    delete from public.ronda_ejecucion where objetivo_id = '${OBJ}';
    delete from public.fichaje where objetivo_id = '${OBJ}';
  `);
}

function fichar(
  c: SupabaseClient,
  tipo: "ingreso" | "egreso",
  id = randomUUID(),
  extra: Record<string, unknown> = {},
) {
  return c.rpc("registrar_fichaje", {
    p_id: id,
    p_objetivo_id: OBJ,
    p_tipo: tipo,
    p_lat: 0,
    p_lng: 0,
    p_precision_m: 10,
    p_dispositivo_en: new Date().toISOString(),
    ...extra,
  });
}

async function filas(tabla: string, columna: string, valor: string) {
  const r = await servicio.from(tabla).select("id").eq(columna, valor);
  return r.data ?? [];
}

beforeAll(async () => {
  limpiar();
  sqlAdmin(`
    delete from public.plan_ronda_punto where objetivo_id = '${OBJ}';
    delete from public.plan_ronda where objetivo_id = '${OBJ}';
    delete from public.punto_control where objetivo_id = '${OBJ}';
    delete from public.asignacion_objetivo where objetivo_id = '${OBJ}';
    delete from public.tipo_novedad where id = '${TIPO}';
    delete from public.objetivo where id = '${OBJ}';
  `);
  await servicio
    .from("objetivo")
    .insert({ id: OBJ, empresa_id: EMPRESA_X, nombre: "IDEM-1" });
  await servicio.from("asignacion_objetivo").insert({
    guardia_id: USUARIOS.guardia_x.id,
    objetivo_id: OBJ,
    empresa_id: EMPRESA_X,
  });
  await servicio.from("tipo_novedad").insert({
    id: TIPO,
    empresa_id: EMPRESA_X,
    nombre: "IDEM-Tipo",
    gravedad: "media",
  });
  await servicio.from("punto_control").insert({
    id: PUNTO,
    empresa_id: EMPRESA_X,
    objetivo_id: OBJ,
    nombre: "IDEM-P",
    lat: 0,
    lng: 0,
    radio_m: 30,
    orden_sugerido: 1,
    qr_token: TOKEN,
  });
  await servicio.from("plan_ronda").insert({
    id: PLAN,
    empresa_id: EMPRESA_X,
    objetivo_id: OBJ,
    nombre: "IDEM-Plan",
    orden_obligatorio: false,
    frecuencia: "horarios_fijos",
    horarios: ["08:00"],
    ventana_min: 10,
    tolerancia_min: 5,
  });
  await servicio.from("plan_ronda_punto").insert({
    plan_ronda_id: PLAN,
    punto_control_id: PUNTO,
    objetivo_id: OBJ,
    empresa_id: EMPRESA_X,
    orden: 1,
  });
  [guardiaX, guardiaY] = await Promise.all([
    clientePorUsuario("guardia_x"),
    clientePorUsuario("guardia_y"),
  ]);
});

beforeEach(() => limpiar());
afterEach(async () => {
  if (subidos.length) await servicio.storage.from("novedades").remove(subidos);
  subidos = [];
});

afterAll(() => {
  limpiar();
  sqlAdmin(`
    delete from public.plan_ronda_punto where objetivo_id = '${OBJ}';
    delete from public.plan_ronda where objetivo_id = '${OBJ}';
    delete from public.punto_control where objetivo_id = '${OBJ}';
    delete from public.asignacion_objetivo where objetivo_id = '${OBJ}';
    delete from public.tipo_novedad where id = '${TIPO}';
    delete from public.objetivo where id = '${OBJ}';
  `);
});

describe("fichaje: reenvio con el mismo UUID", () => {
  it("dos envios = 1 fila; el 2do ok con la misma fila aunque cambien los datos de captura", async () => {
    const id = randomUUID();
    const uno = await fichar(guardiaX, "ingreso", id);
    const dos = await fichar(guardiaX, "ingreso", id, {
      p_lat: 10,
      p_lng: 10,
      p_precision_m: 999,
      p_dispositivo_en: new Date(Date.now() - 60 * MIN).toISOString(),
    });
    expect(uno.error).toBeNull();
    expect(dos.error).toBeNull();
    expect(dos.data).toEqual(uno.data);
    expect(await filas("fichaje", "objetivo_id", OBJ)).toHaveLength(1);
  });

  it("el reenvio de un ingreso despues de registrado el egreso sigue siendo ok (no 'turno_ya_abierto')", async () => {
    const id = randomUUID();
    const uno = await fichar(guardiaX, "ingreso", id);
    expect((await fichar(guardiaX, "egreso")).error).toBeNull();
    const dos = await fichar(guardiaX, "ingreso", id);
    expect(dos.error).toBeNull();
    expect(dos.data).toEqual(uno.data);
    expect(await filas("fichaje", "objetivo_id", OBJ)).toHaveLength(2);
  });

  it("dos envios en paralelo (dos pestanas) dejan 1 fila y ambos responden ok", async () => {
    const id = randomUUID();
    const [a, b] = await Promise.all([
      fichar(guardiaX, "ingreso", id),
      fichar(guardiaX, "ingreso", id),
    ]);
    expect(a.error).toBeNull();
    expect(b.error).toBeNull();
    expect(a.data).toEqual(b.data);
    expect(await filas("fichaje", "objetivo_id", OBJ)).toHaveLength(1);
  });

  it("el UUID de otro usuario no se puede reclamar (no filtra la fila ajena)", async () => {
    const id = randomUUID();
    await fichar(guardiaX, "ingreso", id);
    const ajeno = await guardiaY.rpc("registrar_fichaje", {
      p_id: id,
      p_objetivo_id: OBJ,
      p_tipo: "ingreso",
      p_lat: 0,
      p_lng: 0,
      p_precision_m: 10,
      p_dispositivo_en: new Date().toISOString(),
    });
    expect(ajeno.error).not.toBeNull();
    expect(ajeno.data).toBeNull();
  });
});

describe("escaneo: reenvio con el mismo UUID", () => {
  async function ejecucion(inicio: Date) {
    const r = await servicio.rpc("insertar_ejecuciones", {
      p_plan_id: PLAN,
      p_inicios: [inicio.toISOString()],
    });
    expect(r.error).toBeNull();
    const { data } = await servicio
      .from("ronda_ejecucion")
      .select("id, programada_inicio")
      .eq("plan_ronda_id", PLAN)
      .single();
    return {
      id: data!.id as string,
      inicio: new Date(data!.programada_inicio),
    };
  }

  const escanear = (
    c: SupabaseClient,
    id: string,
    ronda: string,
    dispositivoEn: Date,
    enviadoEn?: Date,
  ) =>
    c.rpc("registrar_escaneo", {
      p_id: id,
      p_qr_token: TOKEN,
      p_ronda_ejecucion_id: ronda,
      p_lat: 0,
      p_lng: 0,
      p_precision_m: 10,
      p_dispositivo_en: dispositivoEn.toISOString(),
      ...(enviadoEn ? { p_enviado_en: enviadoEn.toISOString() } : {}),
    });

  it("dos envios = 1 fila y la misma respuesta, aun con otra hora de envio", async () => {
    expect((await fichar(guardiaX, "ingreso")).error).toBeNull();
    const { id: ronda, inicio } = await ejecucion(
      new Date(Date.now() - 3 * MIN),
    );
    const id = randomUUID();
    const t = new Date(inicio.getTime() + 2 * MIN);
    const uno = await escanear(guardiaX, id, ronda, t, new Date());
    const dos = await escanear(
      guardiaX,
      id,
      ronda,
      new Date(t.getTime() + 1000),
      new Date(Date.now() + 3 * 60 * MIN),
    );
    expect(uno.error).toBeNull();
    expect(uno.data.valido).toBe(true);
    expect(dos.error).toBeNull();
    expect(dos.data).toEqual(uno.data);
    expect(await filas("escaneo", "qr_token_leido", TOKEN)).toHaveLength(1);
  });

  it("el reenvio de un escaneo valido sobre una ronda ya completa responde igual (no 'duplicado_punto')", async () => {
    expect((await fichar(guardiaX, "ingreso")).error).toBeNull();
    const { id: ronda, inicio } = await ejecucion(
      new Date(Date.now() - 3 * MIN),
    );
    const id = randomUUID();
    const t = new Date(inicio.getTime() + MIN);
    const uno = await escanear(guardiaX, id, ronda, t);
    const estado = await servicio
      .from("ronda_ejecucion")
      .select("estado")
      .eq("id", ronda)
      .single();
    expect(estado.data!.estado).toBe("completa");
    const dos = await escanear(guardiaX, id, ronda, t);
    expect(dos.data).toEqual(uno.data);
    expect(dos.data.valido).toBe(true);
  });

  it("escaneo hecho offline dentro de la ventana y sincronizado despues del cierre: valido, tardio y reloj ok", async () => {
    expect((await fichar(guardiaX, "ingreso")).error).toBeNull();
    // Ronda que cerro hace 25 min; el escaneo se capturo en la ventana (min 3).
    const { id: ronda, inicio } = await ejecucion(
      new Date(Date.now() - 40 * MIN),
    );
    const id = randomUUID();
    const r = await escanear(
      guardiaX,
      id,
      ronda,
      new Date(inicio.getTime() + 3 * MIN),
      new Date(),
    );
    expect(r.data).toMatchObject({ valido: true, reloj_sospechoso: false });
    const e = await servicio
      .from("ronda_ejecucion")
      .select("estado, sincronizada_tarde")
      .eq("id", ronda)
      .single();
    expect(e.data).toEqual({ estado: "completa", sincronizada_tarde: true });
  });

  it("dos envios en paralelo dejan 1 fila", async () => {
    expect((await fichar(guardiaX, "ingreso")).error).toBeNull();
    const { id: ronda, inicio } = await ejecucion(
      new Date(Date.now() - 3 * MIN),
    );
    const id = randomUUID();
    const t = new Date(inicio.getTime() + MIN);
    const [a, b] = await Promise.all([
      escanear(guardiaX, id, ronda, t),
      escanear(guardiaX, id, ronda, t),
    ]);
    expect(a.error).toBeNull();
    expect(b.error).toBeNull();
    expect(a.data).toEqual(b.data);
    expect(await filas("escaneo", "qr_token_leido", TOKEN)).toHaveLength(1);
  });
});

describe("novedad y adjunto: reenvio con el mismo UUID", () => {
  const nuevaNovedad = (id: string, extra: Record<string, unknown> = {}) =>
    guardiaX.rpc("registrar_novedad", {
      p_id: id,
      p_objetivo_id: OBJ,
      p_tipo_novedad_id: TIPO,
      p_texto: "Algo paso",
      p_adjuntos_declarados: 1,
      p_dispositivo_en: new Date().toISOString(),
      ...extra,
    });

  it("novedad: dos envios = 1 fila; el 2do ok y con la misma fila", async () => {
    expect((await fichar(guardiaX, "ingreso")).error).toBeNull();
    const id = randomUUID();
    const uno = await nuevaNovedad(id);
    const dos = await nuevaNovedad(id, { p_texto: "otro texto distinto" });
    expect(uno.error).toBeNull();
    expect(dos.error).toBeNull();
    expect(dos.data).toEqual(uno.data);
    expect(dos.data.texto).toBe("Algo paso");
    expect(await filas("novedad", "objetivo_id", OBJ)).toHaveLength(1);
  });

  it("novedad: el reenvio funciona aunque el turno ya se cerro y el tipo se desactivo", async () => {
    expect((await fichar(guardiaX, "ingreso")).error).toBeNull();
    const id = randomUUID();
    const uno = await nuevaNovedad(id);
    expect((await fichar(guardiaX, "egreso")).error).toBeNull();
    await servicio
      .from("tipo_novedad")
      .update({ activo: false })
      .eq("id", TIPO);
    try {
      const dos = await nuevaNovedad(id);
      expect(dos.error).toBeNull();
      expect(dos.data).toEqual(uno.data);
    } finally {
      await servicio
        .from("tipo_novedad")
        .update({ activo: true })
        .eq("id", TIPO);
    }
  });

  it("novedad: el UUID de otro guardia no se puede reclamar (no filtra la fila ajena)", async () => {
    expect((await fichar(guardiaX, "ingreso")).error).toBeNull();
    const id = randomUUID();
    expect((await nuevaNovedad(id)).error).toBeNull();
    const ajeno = await guardiaY.rpc("registrar_novedad", {
      p_id: id,
      p_objetivo_id: OBJ,
      p_tipo_novedad_id: TIPO,
      p_texto: "Robo de id",
      p_adjuntos_declarados: 0,
      p_dispositivo_en: new Date().toISOString(),
    });
    expect(ajeno.error).not.toBeNull();
    expect(ajeno.data).toBeNull();
  });

  it("novedad: dos envios en paralelo dejan 1 fila", async () => {
    expect((await fichar(guardiaX, "ingreso")).error).toBeNull();
    const id = randomUUID();
    const [a, b] = await Promise.all([nuevaNovedad(id), nuevaNovedad(id)]);
    expect(a.error).toBeNull();
    expect(b.error).toBeNull();
    expect(a.data).toEqual(b.data);
    expect(await filas("novedad", "objetivo_id", OBJ)).toHaveLength(1);
  });

  async function conFoto() {
    expect((await fichar(guardiaX, "ingreso")).error).toBeNull();
    const novedad = randomUUID();
    expect((await nuevaNovedad(novedad)).error).toBeNull();
    const adjunto = randomUUID();
    const path = `${EMPRESA_X}/${novedad}/${adjunto}.jpg`;
    const up = await guardiaX.storage
      .from("novedades")
      .upload(path, JPG, { contentType: "image/jpeg", upsert: false });
    expect(up.error).toBeNull();
    subidos.push(path);
    return { novedad, adjunto, path };
  }
  const adjuntar = (
    c: SupabaseClient,
    f: { novedad: string; adjunto: string; path: string },
  ) =>
    c.rpc("registrar_adjunto", {
      p_id: f.adjunto,
      p_novedad_id: f.novedad,
      p_storage_path: f.path,
    });

  it("adjunto: dos envios = 1 fila y el 2do ok", async () => {
    const f = await conFoto();
    const uno = await adjuntar(guardiaX, f);
    const dos = await adjuntar(guardiaX, f);
    expect(uno.error).toBeNull();
    expect(dos.error).toBeNull();
    expect(dos.data).toEqual(uno.data);
    expect(
      await filas("novedad_adjunto", "novedad_id", f.novedad),
    ).toHaveLength(1);
  });

  // GOTCHA (slice 8): la politica de INSERT de Storage cuenta los objetos de la novedad, asi
  // que resubir un objeto que YA esta devuelve 403 (no 409). La cola no puede tratar ese 403
  // como rechazo permanente: confirma con exists() y sigue con registrar_adjunto.
  it("adjunto: resubir un objeto ya subido falla (403/409) pero exists() lo confirma y el registro sigue ok", async () => {
    const f = await conFoto();
    expect((await adjuntar(guardiaX, f)).error).toBeNull();
    const otraVez = await guardiaX.storage
      .from("novedades")
      .upload(f.path, JPG, { contentType: "image/jpeg", upsert: false });
    expect(otraVez.error).not.toBeNull();
    expect(
      (otraVez.error as unknown as { statusCode?: string }).statusCode,
    ).toMatch(/^(403|409)$/);
    const existe = await guardiaX.storage.from("novedades").exists(f.path);
    expect(existe.data).toBe(true);
    expect((await adjuntar(guardiaX, f)).error).toBeNull();
  });

  it("adjunto: reusar el UUID de un adjunto ya registrado para OTRA novedad se rechaza", async () => {
    const f = await conFoto();
    expect((await adjuntar(guardiaX, f)).error).toBeNull();
    const otraNovedad = randomUUID();
    expect((await nuevaNovedad(otraNovedad)).error).toBeNull();
    const r = await adjuntar(guardiaX, { ...f, novedad: otraNovedad });
    expect(r.error).not.toBeNull();
    expect(r.data).toBeNull();
  });

  it("adjunto: exists() es false para un objeto que no esta, y no filtra objetos de otra empresa", async () => {
    const f = await conFoto();
    const nada = await guardiaX.storage
      .from("novedades")
      .exists(`${EMPRESA_X}/${f.novedad}/${randomUUID()}.jpg`);
    expect(nada.data).toBe(false);
    const ajeno = await guardiaY.storage.from("novedades").exists(f.path);
    expect(ajeno.data).toBe(false);
  });

  it("adjunto: el reenvio funciona despues del egreso y en paralelo deja 1 fila", async () => {
    const f = await conFoto();
    expect((await fichar(guardiaX, "egreso")).error).toBeNull();
    const [a, b] = await Promise.all([
      adjuntar(guardiaX, f),
      adjuntar(guardiaX, f),
    ]);
    expect(a.error).toBeNull();
    expect(b.error).toBeNull();
    expect(a.data).toEqual(b.data);
    expect(
      await filas("novedad_adjunto", "novedad_id", f.novedad),
    ).toHaveLength(1);
  });
});
