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
  API_ANON_KEY,
  API_URL,
  clientePorUsuario,
  clienteServicio,
  EMPRESA_X,
  EMPRESA_Y,
  sqlAdmin,
  USUARIOS,
} from "./helpers";

// Slice 7b (7.4, 7.6): fotos de novedades. Bucket privado `novedades` (solo jpeg/png/webp,
// <= 10 MB, politicas por empresa/autor, URLs firmadas) + novedad_adjunto inmutable +
// registrar_adjunto idempotente (R5.3, R5.5).

const OBJ = "bbbbbbbb-0000-0000-0000-0000000007b1"; // X, asignado
const OBJ_NOASIG = "bbbbbbbb-0000-0000-0000-0000000007b3"; // X, sin guardias
const OBJ_Y = "bbbbbbbb-0000-0000-0000-0000000007b4"; // Y
const OBJETIVOS = [OBJ, OBJ_NOASIG, OBJ_Y];
const T_X = "eeeeeeee-0000-0000-0000-0000000007e1";
const T_Y = "eeeeeeee-0000-0000-0000-0000000007e2";

const MB = 1024 * 1024;
const servicio = clienteServicio();
let guardiaX: SupabaseClient;
let guardiaY: SupabaseClient;
let supervisorX: SupabaseClient;
let supervisorY: SupabaseClient;
let adminX: SupabaseClient;
let subidos: string[] = [];

const lista = (ids: string[]) => ids.map((i) => `'${i}'`).join(",");

// PNG 1x1 valido.
const PNG = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  ),
  (c) => c.charCodeAt(0),
);
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9]);

function limpiarDb() {
  sqlAdmin(`
    delete from public.novedad_adjunto where novedad_id in (select id from public.novedad where objetivo_id in (${lista(OBJETIVOS)}));
    delete from public.novedad where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.fichaje where objetivo_id in (${lista(OBJETIVOS)});
  `);
}
async function limpiarStorage() {
  if (subidos.length) await servicio.storage.from("novedades").remove(subidos);
  subidos = [];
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

/** Novedad del guardia X en turno con N fotos declaradas. */
async function novedadDeGuardia(declaradas: number) {
  await ingreso(guardiaX);
  const id = randomUUID();
  const r = await guardiaX.rpc("registrar_novedad", {
    p_id: id,
    p_objetivo_id: OBJ,
    p_tipo_novedad_id: T_X,
    p_texto: "Con fotos",
    p_adjuntos_declarados: declaradas,
    p_dispositivo_en: new Date().toISOString(),
  });
  expect(r.error).toBeNull();
  return id;
}

/** Novedad sembrada por servicio (autor y objetivo a eleccion), sin pasar por la RPC. */
async function novedadSembrada(opts: {
  objetivo: string;
  guardia: string;
  declaradas: number;
}) {
  const id = randomUUID();
  const empresa = opts.objetivo === OBJ_Y ? EMPRESA_Y : EMPRESA_X;
  const r = await servicio.from("novedad").insert({
    id,
    empresa_id: empresa,
    objetivo_id: opts.objetivo,
    guardia_id: opts.guardia,
    tipo_novedad_id: empresa === EMPRESA_Y ? T_Y : T_X,
    gravedad: "media",
    texto: "Sembrada",
    adjuntos_declarados: opts.declaradas,
    dispositivo_en: new Date().toISOString(),
    registrado_por: opts.guardia,
  });
  expect(r.error).toBeNull();
  return id;
}

const ruta = (novedad: string, adjunto = randomUUID(), ext = "jpg") => ({
  adjunto,
  path: `${EMPRESA_X}/${novedad}/${adjunto}.${ext}`,
});

async function subir(
  c: SupabaseClient,
  path: string,
  cuerpo: Uint8Array | Blob = JPG,
  contentType = "image/jpeg",
  upsert = false,
) {
  const r = await c.storage
    .from("novedades")
    .upload(path, cuerpo, { contentType, upsert });
  if (!r.error) subidos.push(path);
  return r;
}

const adjuntar = (
  c: SupabaseClient,
  novedad: string,
  adjunto: string,
  path: string,
) =>
  c.rpc("registrar_adjunto", {
    p_id: adjunto,
    p_novedad_id: novedad,
    p_storage_path: path,
  });

beforeAll(async () => {
  limpiarDb();
  sqlAdmin(`
    delete from public.asignacion_objetivo where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.objetivo where id in (${lista(OBJETIVOS)});
    delete from public.tipo_novedad where id in ('${T_X}','${T_Y}');
  `);
  await servicio.from("objetivo").insert([
    { id: OBJ, empresa_id: EMPRESA_X, nombre: "A-1" },
    { id: OBJ_NOASIG, empresa_id: EMPRESA_X, nombre: "A-3" },
    { id: OBJ_Y, empresa_id: EMPRESA_Y, nombre: "A-Y" },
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
  const t = await servicio.from("tipo_novedad").insert([
    { id: T_X, empresa_id: EMPRESA_X, nombre: "A-Tipo", gravedad: "media" },
    { id: T_Y, empresa_id: EMPRESA_Y, nombre: "A-TipoY", gravedad: "media" },
  ]);
  expect(t.error).toBeNull();
  [guardiaX, guardiaY, supervisorX, supervisorY, adminX] = await Promise.all([
    clientePorUsuario("guardia_x"),
    clientePorUsuario("guardia_y"),
    clientePorUsuario("supervisor_x"),
    clientePorUsuario("supervisor_y"),
    clientePorUsuario("admin_x"),
  ]);
});

beforeEach(() => {
  limpiarDb();
});
afterEach(limpiarStorage);

afterAll(async () => {
  await limpiarStorage();
  limpiarDb();
  sqlAdmin(`
    delete from public.asignacion_objetivo where objetivo_id in (${lista(OBJETIVOS)});
    delete from public.objetivo where id in (${lista(OBJETIVOS)});
    delete from public.tipo_novedad where id in ('${T_X}','${T_Y}');
  `);
});

// ---------------------------------------------------------------------------
describe("Storage novedades: subida (R5.5)", () => {
  it("el autor sube una foto a su novedad con foto declarada", async () => {
    const n = await novedadDeGuardia(1);
    const { error } = await subir(guardiaX, ruta(n).path);
    expect(error).toBeNull();
  });

  it("acepta png y webp ademas de jpeg", async () => {
    const n = await novedadDeGuardia(3);
    expect(
      (await subir(guardiaX, ruta(n, undefined, "png").path, PNG, "image/png"))
        .error,
    ).toBeNull();
    expect(
      (
        await subir(
          guardiaX,
          ruta(n, undefined, "webp").path,
          JPG,
          "image/webp",
        )
      ).error,
    ).toBeNull();
    expect((await subir(guardiaX, ruta(n).path)).error).toBeNull();
  });

  it("sin fotos declaradas no se puede subir nada", async () => {
    const n = await novedadDeGuardia(0);
    const { error } = await subir(guardiaX, ruta(n).path);
    expect(error).not.toBeNull();
  });

  it("no se puede subir mas fotos que las declaradas", async () => {
    const n = await novedadDeGuardia(1);
    expect((await subir(guardiaX, ruta(n).path)).error).toBeNull();
    const otra = await subir(guardiaX, ruta(n).path);
    expect(otra.error).not.toBeNull();
  });

  it("una foto de 15 MB se rechaza (limite 10 MB)", async () => {
    const n = await novedadDeGuardia(1);
    const { error } = await subir(
      guardiaX,
      ruta(n).path,
      new Uint8Array(15 * MB),
    );
    expect(error).not.toBeNull();
  });

  it("10 MB exactos entran; 10 MB + 1 byte no", async () => {
    const n = await novedadDeGuardia(2);
    const justo = await subir(guardiaX, ruta(n).path, new Uint8Array(10 * MB));
    expect(justo.error).toBeNull();
    const pasado = await subir(
      guardiaX,
      ruta(n).path,
      new Uint8Array(10 * MB + 1),
    );
    expect(pasado.error).not.toBeNull();
  });

  it.each([
    ["application/pdf", "pdf"],
    ["image/svg+xml", "svg"],
    ["text/html", "html"],
    ["image/gif", "gif"],
  ])("rechaza %s", async (tipo, ext) => {
    const n = await novedadDeGuardia(2);
    const cuerpo = new TextEncoder().encode("%PDF-1.4");
    const sobreJpg = await subir(guardiaX, ruta(n).path, cuerpo, tipo);
    expect(sobreJpg.error).not.toBeNull();
    const conExt = await subir(
      guardiaX,
      ruta(n, undefined, ext).path,
      cuerpo,
      tipo,
    );
    expect(conExt.error).not.toBeNull();
  });

  it("no se puede pisar ni repetir un objeto (sin politica UPDATE)", async () => {
    const n = await novedadDeGuardia(2);
    const r = ruta(n);
    expect((await subir(guardiaX, r.path)).error).toBeNull();
    expect((await subir(guardiaX, r.path)).error).not.toBeNull();
    expect(
      (await subir(guardiaX, r.path, PNG, "image/png", true)).error,
    ).not.toBeNull();
    const d = await servicio.storage.from("novedades").download(r.path);
    expect(d.data?.size).toBe(JPG.length);
  });

  it("nadie borra ni mueve fotos (evidencia inmutable)", async () => {
    const n = await novedadDeGuardia(1);
    const r = ruta(n);
    await subir(guardiaX, r.path);
    for (const c of [guardiaX, supervisorX, adminX]) {
      await c.storage.from("novedades").remove([r.path]);
      const m = await c.storage
        .from("novedades")
        .move(r.path, `${EMPRESA_X}/${n}/${randomUUID()}.jpg`);
      expect(m.error).not.toBeNull();
    }
    const { data } = await servicio.storage
      .from("novedades")
      .list(`${EMPRESA_X}/${n}`);
    expect(data?.map((o) => o.name)).toEqual([`${r.adjunto}.jpg`]);
  });
});

describe("Storage novedades: quien NO puede subir", () => {
  it("un guardia que no es el autor", async () => {
    const ajena = await novedadSembrada({
      objetivo: OBJ,
      guardia: USUARIOS.admin_x.id,
      declaradas: 2,
    });
    const { error } = await subir(guardiaX, ruta(ajena).path);
    expect(error).not.toBeNull();
  });

  it.each([
    ["supervisor", () => supervisorX],
    ["admin", () => adminX],
  ] as const)("%s no sube fotos", async (_r, c) => {
    const n = await novedadDeGuardia(1);
    const { error } = await subir(c(), ruta(n).path);
    expect(error).not.toBeNull();
  });

  it("un guardia de OTRA empresa (prefijo ajeno y propio)", async () => {
    const n = await novedadDeGuardia(1);
    const ajeno = await subir(guardiaY, ruta(n).path);
    expect(ajeno.error).not.toBeNull();
    const conSuPrefijo = await subir(
      guardiaY,
      `${EMPRESA_Y}/${n}/${randomUUID()}.jpg`,
    );
    expect(conSuPrefijo.error).not.toBeNull();
  });

  it("si le quitaron el objetivo, ya no sube", async () => {
    const n = await novedadDeGuardia(1);
    await servicio
      .from("asignacion_objetivo")
      .delete()
      .eq("objetivo_id", OBJ)
      .eq("guardia_id", USUARIOS.guardia_x.id);
    const r = await subir(guardiaX, ruta(n).path);
    await servicio.from("asignacion_objetivo").insert({
      guardia_id: USUARIOS.guardia_x.id,
      objetivo_id: OBJ,
      empresa_id: EMPRESA_X,
    });
    expect(r.error).not.toBeNull();
  });

  it.each([
    [
      "novedad inexistente",
      () => `${EMPRESA_X}/${randomUUID()}/${randomUUID()}.jpg`,
    ],
    ["sin carpeta de novedad", () => `${EMPRESA_X}/${randomUUID()}.jpg`],
    ["suelto en la raiz", () => `${randomUUID()}.jpg`],
    [
      "carpeta de novedad no uuid",
      () => `${EMPRESA_X}/no-es-uuid/${randomUUID()}.jpg`,
    ],
  ])("ruta invalida: %s", async (_caso, armar) => {
    await novedadDeGuardia(1);
    const { error } = await subir(guardiaX, armar());
    expect(error).not.toBeNull();
  });

  it("nombre de archivo que no es uuid.ext o con carpeta extra", async () => {
    const n = await novedadDeGuardia(5);
    expect(
      (await subir(guardiaX, `${EMPRESA_X}/${n}/foto.jpg`)).error,
    ).not.toBeNull();
    expect(
      (await subir(guardiaX, `${EMPRESA_X}/${n}/sub/${randomUUID()}.jpg`))
        .error,
    ).not.toBeNull();
    expect(
      (await subir(guardiaX, `${EMPRESA_X}/${n}/${randomUUID()}.jpg.exe`))
        .error,
    ).not.toBeNull();
    // Extension fuera de la lista aunque el contenido declarado sea una imagen valida.
    expect(
      (await subir(guardiaX, `${EMPRESA_X}/${n}/${randomUUID()}.pdf`)).error,
    ).not.toBeNull();
  });

  it("el prefijo de la ruta debe ser el de la empresa del autor (aunque la novedad sea suya)", async () => {
    const n = await novedadDeGuardia(1);
    const { error } = await subir(
      guardiaX,
      `${EMPRESA_Y}/${n}/${randomUUID()}.jpg`,
    );
    expect(error).not.toBeNull();
  });

  it("un objeto con el mismo nombre en otro bucket no consume el cupo de fotos", async () => {
    const n = await novedadDeGuardia(1);
    const r = ruta(n, undefined, "png");
    const up = await servicio.storage
      .from("marca")
      .upload(r.path, PNG, { contentType: "image/png" });
    expect(up.error).toBeNull();
    try {
      const { error } = await subir(guardiaX, ruta(n).path);
      expect(error).toBeNull();
    } finally {
      await servicio.storage.from("marca").remove([r.path]);
    }
  });

  it("la politica de novedades no habilita subir a OTRO bucket", async () => {
    const n = await novedadDeGuardia(1);
    const r = ruta(n, undefined, "png");
    const { error } = await guardiaX.storage
      .from("marca")
      .upload(r.path, PNG, { contentType: "image/png" });
    expect(error).not.toBeNull();
    await servicio.storage.from("marca").remove([r.path]);
  });

  it("sin sesion no sube", async () => {
    const { createClient } = await import("@supabase/supabase-js");
    const anon = createClient(API_URL, API_ANON_KEY, {
      auth: { persistSession: false },
    });
    const n = await novedadDeGuardia(1);
    const { error } = await subir(anon, ruta(n).path);
    expect(error).not.toBeNull();
  });
});

describe("Storage novedades: lectura por URL firmada", () => {
  async function conFoto() {
    const n = await novedadDeGuardia(1);
    const r = ruta(n);
    expect((await subir(guardiaX, r.path)).error).toBeNull();
    return r.path;
  }

  it("el guardia asignado y el supervisor/admin de la empresa obtienen URL firmada que funciona", async () => {
    const path = await conFoto();
    for (const c of [guardiaX, supervisorX, adminX]) {
      const { data, error } = await c.storage
        .from("novedades")
        .createSignedUrl(path, 60);
      expect(error).toBeNull();
      const r = await fetch(data!.signedUrl);
      expect(r.status).toBe(200);
      expect(r.headers.get("content-type")).toContain("image/jpeg");
    }
  });

  it.each([
    ["guardia de otra empresa", () => guardiaY],
    ["supervisor de otra empresa", () => supervisorY],
  ] as const)("%s NO obtiene URL firmada ni descarga", async (_r, c) => {
    const path = await conFoto();
    const s = await c().storage.from("novedades").createSignedUrl(path, 60);
    expect(s.error).not.toBeNull();
    const d = await c().storage.from("novedades").download(path);
    expect(d.error).not.toBeNull();
  });

  it("un guardia de la misma empresa SIN asignacion al objetivo tampoco", async () => {
    const n = await novedadSembrada({
      objetivo: OBJ_NOASIG,
      guardia: USUARIOS.admin_x.id,
      declaradas: 1,
    });
    const path = ruta(n).path;
    const up = await servicio.storage
      .from("novedades")
      .upload(path, JPG, { contentType: "image/jpeg" });
    expect(up.error).toBeNull();
    subidos.push(path);
    const guardia = await guardiaX.storage
      .from("novedades")
      .createSignedUrl(path, 60);
    expect(guardia.error).not.toBeNull();
    const sup = await supervisorX.storage
      .from("novedades")
      .createSignedUrl(path, 60);
    expect(sup.error).toBeNull();
  });

  it("el prefijo de la ruta tambien cuenta para leer (objeto bajo otra empresa)", async () => {
    const n = await novedadDeGuardia(1);
    const path = `${EMPRESA_Y}/${n}/${randomUUID()}.jpg`;
    const up = await servicio.storage
      .from("novedades")
      .upload(path, JPG, { contentType: "image/jpeg" });
    expect(up.error).toBeNull();
    subidos.push(path);
    const s = await guardiaX.storage
      .from("novedades")
      .createSignedUrl(path, 60);
    expect(s.error).not.toBeNull();
  });

  it("el bucket es privado: la URL publica no sirve ni con anon", async () => {
    const path = await conFoto();
    const r = await fetch(
      `${API_URL}/storage/v1/object/public/novedades/${path}`,
    );
    expect(r.status).not.toBe(200);
    const anon = await fetch(`${API_URL}/storage/v1/object/novedades/${path}`, {
      headers: { apikey: API_ANON_KEY },
    });
    expect(anon.status).not.toBe(200);
  });

  it("list solo muestra las carpetas visibles", async () => {
    const n = await novedadDeGuardia(1);
    const r = ruta(n);
    await subir(guardiaX, r.path);
    const propio = await guardiaX.storage
      .from("novedades")
      .list(`${EMPRESA_X}/${n}`);
    expect(propio.data?.map((o) => o.name)).toEqual([`${r.adjunto}.jpg`]);
    const ajeno = await guardiaY.storage
      .from("novedades")
      .list(`${EMPRESA_X}/${n}`);
    expect(ajeno.data ?? []).toEqual([]);
  });
});

describe("registrar_adjunto (R5.3, R6.4)", () => {
  it("registra la foto subida: tipo y tamano salen de Storage", async () => {
    const n = await novedadDeGuardia(1);
    const r = ruta(n, undefined, "png");
    await subir(guardiaX, r.path, PNG, "image/png");
    const res = await adjuntar(guardiaX, n, r.adjunto, r.path);
    expect(res.error).toBeNull();
    expect(res.data).toMatchObject({
      id: r.adjunto,
      empresa_id: EMPRESA_X,
      novedad_id: n,
      storage_path: r.path,
      mime: "image/png",
      bytes: PNG.length,
    });
  });

  it("es idempotente por UUID", async () => {
    const n = await novedadDeGuardia(1);
    const r = ruta(n);
    await subir(guardiaX, r.path);
    const uno = await adjuntar(guardiaX, n, r.adjunto, r.path);
    const dos = await adjuntar(guardiaX, n, r.adjunto, r.path);
    expect(dos.error).toBeNull();
    expect(dos.data).toEqual(uno.data);
    const { data } = await servicio
      .from("novedad_adjunto")
      .select("id")
      .eq("novedad_id", n);
    expect(data).toHaveLength(1);
  });

  it("funciona despues del egreso (la foto puede sincronizarse tarde)", async () => {
    const n = await novedadDeGuardia(1);
    const r = ruta(n);
    await subir(guardiaX, r.path);
    await guardiaX.rpc("registrar_fichaje", {
      p_id: randomUUID(),
      p_objetivo_id: OBJ,
      p_tipo: "egreso",
      p_lat: 0,
      p_lng: 0,
      p_precision_m: 10,
      p_dispositivo_en: new Date().toISOString(),
    });
    expect((await adjuntar(guardiaX, n, r.adjunto, r.path)).error).toBeNull();
  });

  it("sin el objeto en Storage se rechaza (adjunto_no_subido)", async () => {
    const n = await novedadDeGuardia(1);
    const r = ruta(n);
    const res = await adjuntar(guardiaX, n, r.adjunto, r.path);
    expect(res.error?.message).toContain("adjunto_no_subido");
  });

  it("no admite mas adjuntos que los declarados (adjuntos_excedidos)", async () => {
    const n = await novedadDeGuardia(1);
    const a = ruta(n);
    const b = ruta(n);
    await subir(guardiaX, a.path);
    // El segundo objeto lo sube el servicio: la RPC debe frenar igual.
    const up = await servicio.storage
      .from("novedades")
      .upload(b.path, JPG, { contentType: "image/jpeg" });
    expect(up.error).toBeNull();
    subidos.push(b.path);
    expect((await adjuntar(guardiaX, n, a.adjunto, a.path)).error).toBeNull();
    const res = await adjuntar(guardiaX, n, b.adjunto, b.path);
    expect(res.error?.message).toContain("adjuntos_excedidos");
  });

  it.each([
    [
      "ruta de otra novedad",
      (n: string, a: string) => `${EMPRESA_X}/${randomUUID()}/${a}.jpg`,
    ],
    [
      "otro prefijo de empresa",
      (n: string, a: string) => `${EMPRESA_Y}/${n}/${a}.jpg`,
    ],
    [
      "otro id de adjunto",
      (n: string) => `${EMPRESA_X}/${n}/${randomUUID()}.jpg`,
    ],
    ["sin extension", (n: string, a: string) => `${EMPRESA_X}/${n}/${a}`],
  ])("ruta que no corresponde: %s (ruta_invalida)", async (_caso, armar) => {
    const n = await novedadDeGuardia(1);
    const a = randomUUID();
    const res = await adjuntar(guardiaX, n, a, armar(n, a));
    expect(res.error?.message).toContain("ruta_invalida");
  });

  it("solo cuenta el objeto del bucket novedades (no el de otro bucket con la misma ruta)", async () => {
    const n = await novedadDeGuardia(1);
    const r = ruta(n, undefined, "png");
    const up = await servicio.storage
      .from("marca")
      .upload(r.path, PNG, { contentType: "image/png" });
    expect(up.error).toBeNull();
    try {
      const res = await adjuntar(guardiaX, n, r.adjunto, r.path);
      expect(res.error?.message).toContain("adjunto_no_subido");
    } finally {
      await servicio.storage.from("marca").remove([r.path]);
    }
  });

  it("la extension debe coincidir con el tipo real del objeto (mime_invalido)", async () => {
    const n = await novedadDeGuardia(1);
    const r = ruta(n);
    const up = await servicio.storage
      .from("novedades")
      .upload(r.path, PNG, { contentType: "image/png" });
    expect(up.error).toBeNull();
    subidos.push(r.path);
    const res = await adjuntar(guardiaX, n, r.adjunto, r.path);
    expect(res.error?.message).toContain("mime_invalido");
  });

  it("un UUID de adjunto ya usado en OTRA novedad se rechaza (42501)", async () => {
    const n1 = await novedadDeGuardia(1);
    const r = ruta(n1);
    await subir(guardiaX, r.path);
    await adjuntar(guardiaX, n1, r.adjunto, r.path);
    const n2 = randomUUID();
    await guardiaX.rpc("registrar_novedad", {
      p_id: n2,
      p_objetivo_id: OBJ,
      p_tipo_novedad_id: T_X,
      p_texto: "Otra",
      p_adjuntos_declarados: 1,
      p_dispositivo_en: new Date().toISOString(),
    });
    const res = await adjuntar(
      guardiaX,
      n2,
      r.adjunto,
      `${EMPRESA_X}/${n2}/${r.adjunto}.jpg`,
    );
    expect(res.error?.code).toBe("42501");
  });

  it("solo el autor: otro guardia, supervisor, admin y otra empresa reciben 42501", async () => {
    const n = await novedadDeGuardia(1);
    const r = ruta(n);
    await subir(guardiaX, r.path);
    for (const c of [guardiaY, supervisorX, supervisorY, adminX]) {
      const res = await adjuntar(c, n, r.adjunto, r.path);
      expect(res.error?.code).toBe("42501");
    }
    const { data } = await servicio
      .from("novedad_adjunto")
      .select("id")
      .eq("novedad_id", n);
    expect(data).toEqual([]);
  });

  it("no se adjunta a la novedad de otro autor aunque sea del mismo objetivo", async () => {
    const ajena = await novedadSembrada({
      objetivo: OBJ,
      guardia: USUARIOS.admin_x.id,
      declaradas: 1,
    });
    const r = ruta(ajena);
    await servicio.storage
      .from("novedades")
      .upload(r.path, JPG, { contentType: "image/jpeg" });
    subidos.push(r.path);
    const res = await adjuntar(guardiaX, ajena, r.adjunto, r.path);
    expect(res.error?.code).toBe("42501");
  });

  it("si le quitaron el objetivo, ya no adjunta (42501)", async () => {
    const n = await novedadDeGuardia(1);
    const r = ruta(n);
    await subir(guardiaX, r.path);
    await servicio
      .from("asignacion_objetivo")
      .delete()
      .eq("objetivo_id", OBJ)
      .eq("guardia_id", USUARIOS.guardia_x.id);
    const res = await adjuntar(guardiaX, n, r.adjunto, r.path);
    await servicio.from("asignacion_objetivo").insert({
      guardia_id: USUARIOS.guardia_x.id,
      objetivo_id: OBJ,
      empresa_id: EMPRESA_X,
    });
    expect(res.error?.code).toBe("42501");
  });
});

describe("novedad_adjunto: tabla (inmutable, RLS, restricciones)", () => {
  async function conAdjunto() {
    const n = await novedadDeGuardia(1);
    const r = ruta(n);
    await subir(guardiaX, r.path);
    await adjuntar(guardiaX, n, r.adjunto, r.path);
    return { n, ...r };
  }

  it("ni siquiera service_role puede UPDATE/DELETE (trigger)", async () => {
    const { adjunto } = await conAdjunto();
    const u = await servicio
      .from("novedad_adjunto")
      .update({ bytes: 1 })
      .eq("id", adjunto);
    expect(u.error?.code).toBe("42501");
    const d = await servicio.from("novedad_adjunto").delete().eq("id", adjunto);
    expect(d.error?.code).toBe("42501");
  });

  it.each([
    ["guardia", () => guardiaX],
    ["supervisor", () => supervisorX],
    ["admin", () => adminX],
  ] as const)("%s no modifica ni borra adjuntos", async (_r, c) => {
    const { adjunto } = await conAdjunto();
    await c().from("novedad_adjunto").update({ bytes: 1 }).eq("id", adjunto);
    await c().from("novedad_adjunto").delete().eq("id", adjunto);
    const { data } = await servicio
      .from("novedad_adjunto")
      .select("bytes")
      .eq("id", adjunto);
    expect(data).toHaveLength(1);
    expect(data![0].bytes).toBe(JPG.length);
  });

  it.each([
    ["guardia", () => guardiaX],
    ["supervisor", () => supervisorX],
    ["admin", () => adminX],
  ] as const)("%s no inserta directo", async (_r, c) => {
    const n = await novedadDeGuardia(1);
    const id = randomUUID();
    const r = await c()
      .from("novedad_adjunto")
      .insert({
        id,
        empresa_id: EMPRESA_X,
        novedad_id: n,
        storage_path: `${EMPRESA_X}/${n}/${id}.jpg`,
        mime: "image/jpeg",
        bytes: 10,
      });
    expect(r.error?.code).toBe("42501");
  });

  it("el CHECK exige que la ruta cuelgue de la empresa del registro (23514)", async () => {
    const n = await novedadSembrada({
      objetivo: OBJ,
      guardia: USUARIOS.admin_x.id,
      declaradas: 1,
    });
    const id = randomUUID();
    const r = await servicio.from("novedad_adjunto").insert({
      id,
      empresa_id: EMPRESA_X,
      novedad_id: n,
      storage_path: `${EMPRESA_Y}/${n}/${id}.jpg`,
      mime: "image/jpeg",
      bytes: 10,
    });
    expect(r.error?.code).toBe("23514");
  });

  it("lectura: asignado y gestion de la empresa si; otra empresa y no asignado no", async () => {
    const { n } = await conAdjunto();
    for (const c of [guardiaX, supervisorX, adminX]) {
      const { data } = await c
        .from("novedad_adjunto")
        .select("id")
        .eq("novedad_id", n);
      expect(data).toHaveLength(1);
    }
    for (const c of [guardiaY, supervisorY]) {
      const { data } = await c
        .from("novedad_adjunto")
        .select("id")
        .eq("novedad_id", n);
      expect(data).toEqual([]);
    }
  });

  it("un guardia de la empresa sin asignacion al objetivo no ve los adjuntos", async () => {
    const n = await novedadSembrada({
      objetivo: OBJ_NOASIG,
      guardia: USUARIOS.admin_x.id,
      declaradas: 1,
    });
    const id = randomUUID();
    const ins = await servicio.from("novedad_adjunto").insert({
      id,
      empresa_id: EMPRESA_X,
      novedad_id: n,
      storage_path: `${EMPRESA_X}/${n}/${id}.jpg`,
      mime: "image/jpeg",
      bytes: 10,
    });
    expect(ins.error).toBeNull();
    const g = await guardiaX.from("novedad_adjunto").select("id").eq("id", id);
    expect(g.data).toEqual([]);
    const s = await supervisorX
      .from("novedad_adjunto")
      .select("id")
      .eq("id", id);
    expect(s.data).toHaveLength(1);
  });

  it.each([
    ["mime pdf", { mime: "application/pdf" }],
    ["mime gif", { mime: "image/gif" }],
    ["0 bytes", { bytes: 0 }],
    ["10 MB + 1", { bytes: 10 * MB + 1 }],
    ["ruta de otra empresa", { storage_path: `${EMPRESA_Y}/x/y.jpg` }],
    ["ruta con extension pdf", { pdf: true }],
  ])("el CHECK rechaza %s (23514)", async (_caso, cambio) => {
    const n = await novedadSembrada({
      objetivo: OBJ,
      guardia: USUARIOS.admin_x.id,
      declaradas: 1,
    });
    const id = randomUUID();
    const base = {
      id,
      empresa_id: EMPRESA_X,
      novedad_id: n,
      storage_path: `${EMPRESA_X}/${n}/${id}.jpg`,
      mime: "image/jpeg",
      bytes: 10,
    };
    const fila =
      "pdf" in cambio
        ? { ...base, storage_path: `${EMPRESA_X}/${n}/${id}.pdf` }
        : { ...base, ...cambio };
    const r = await servicio.from("novedad_adjunto").insert(fila);
    expect(r.error?.code).toBe("23514");
  });

  it("10 MB exactos y 1 byte son validos; la ruta unica no admite repetir", async () => {
    const n = await novedadSembrada({
      objetivo: OBJ,
      guardia: USUARIOS.admin_x.id,
      declaradas: 2,
    });
    const id = randomUUID();
    const fila = (bytes: number, adj = id) => ({
      id: adj,
      empresa_id: EMPRESA_X,
      novedad_id: n,
      storage_path: `${EMPRESA_X}/${n}/${adj}.jpg`,
      mime: "image/jpeg",
      bytes,
    });
    expect(
      (await servicio.from("novedad_adjunto").insert(fila(10 * MB))).error,
    ).toBeNull();
    expect(
      (await servicio.from("novedad_adjunto").insert(fila(1, randomUUID())))
        .error,
    ).toBeNull();
    const dup = await servicio
      .from("novedad_adjunto")
      .insert({ ...fila(5, randomUUID()), storage_path: fila(5).storage_path });
    expect(dup.error).not.toBeNull();
  });
});
