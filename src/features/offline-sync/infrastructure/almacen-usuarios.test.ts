// @vitest-environment node
import "fake-indexeddb/auto";

import { openDB } from "idb";
import { afterEach, describe, expect, it } from "vitest";

import { abrirAlmacen, type Almacen } from "./almacen-idb";

/**
 * Cola offline por usuario: dos personas que comparten el dispositivo (y la misma base
 * IndexedDB) no se ven, no se envian ni se pisan los items. Nada se descarta sin ack (R6.7).
 */

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

let contador = 0;
const nuevoNombre = () => `vigilancia-usuarios-${++contador}`;
const abiertos: Almacen[] = [];
async function abrir(nombre: string, usuarioId: string) {
  const a = await abrirAlmacen({ nombre, usuarioId });
  abiertos.push(a);
  return a;
}
afterEach(() => abiertos.splice(0).forEach((a) => a.cerrar()));

const escaneo = (token = "tok") => ({
  tipo: "escaneo" as const,
  dispositivoEn: "2026-01-10T12:00:00.000Z",
  payload: {
    qrToken: token,
    rondaEjecucionId: null,
    lat: -34.6,
    lng: -58.4,
    precisionM: 8,
  },
});

const novedad = {
  tipo: "novedad" as const,
  dispositivoEn: "2026-01-10T12:00:00.000Z",
  payload: {
    objetivoId: "obj",
    tipoId: "tipo",
    texto: "texto privado de A",
    adjuntosDeclarados: 1,
    lat: null,
    lng: null,
    precisionM: null,
  },
};
const adjunto = {
  tipo: "adjunto" as const,
  dispositivoEn: novedad.dispositivoEn,
  payload: { novedadId: "n", empresaId: "e" },
};

describe("almacen por usuario: aislamiento de la cola", () => {
  it("cada item queda marcado con el usuario que lo encolo", async () => {
    const a = await abrir(nuevoNombre(), A);
    const item = await a.encolar(escaneo());
    expect(item.duenoId).toBe(A);
    expect((await a.listar())[0].duenoId).toBe(A);
  });

  it("B no ve en listar() los items de A, y viceversa, en la misma base", async () => {
    const nombre = nuevoNombre();
    const a = await abrir(nombre, A);
    const b = await abrir(nombre, B);
    const deA = await a.encolar(escaneo("de-a"));
    const deB = await b.encolar(escaneo("de-b"));
    expect((await a.listar()).map((i) => i.id)).toEqual([deA.id]);
    expect((await b.listar()).map((i) => i.id)).toEqual([deB.id]);
  });

  it("B no puede obtener, actualizar ni eliminar un item de A por id", async () => {
    const nombre = nuevoNombre();
    const a = await abrir(nombre, A);
    const b = await abrir(nombre, B);
    const deA = await a.encolar(escaneo());
    expect(await b.obtener(deA.id)).toBeUndefined();
    await b.actualizar({ ...deA, estado: "error", errorMotivo: "hackeado" });
    await b.eliminar(deA.id);
    const intacto = await a.obtener(deA.id);
    expect(intacto).toMatchObject({ estado: "pendiente", errorMotivo: null });
  });

  it("actualizar no permite cambiar de dueno un item propio", async () => {
    const nombre = nuevoNombre();
    const a = await abrir(nombre, A);
    const b = await abrir(nombre, B);
    const deA = await a.encolar(escaneo());
    await a.actualizar({ ...deA, duenoId: B, intentos: 3 });
    expect(await b.obtener(deA.id)).toBeUndefined();
    expect(await a.obtener(deA.id)).toMatchObject({ duenoId: A, intentos: 3 });
  });

  it("los items de A siguen guardados mientras B trabaja, y A los recupera al volver", async () => {
    const nombre = nuevoNombre();
    const a1 = await abrirAlmacen({ nombre, usuarioId: A });
    const deA = await a1.encolar(escaneo("pendiente-de-a"));
    a1.cerrar();
    const b = await abrir(nombre, B);
    await b.encolar(escaneo("de-b"));
    const itemB = (await b.listar())[0];
    await b.eliminar(itemB.id);
    expect(await b.listar()).toEqual([]);
    const a2 = await abrir(nombre, A);
    expect(await a2.listar()).toEqual([deA]);
  });

  it("la secuencia FIFO es global: los items de dos usuarios nunca comparten creadoSeq", async () => {
    const nombre = nuevoNombre();
    const a = await abrir(nombre, A);
    const b = await abrir(nombre, B);
    const s = [
      (await a.encolar(escaneo("1"))).creadoSeq,
      (await b.encolar(escaneo("2"))).creadoSeq,
      (await a.encolar(escaneo("3"))).creadoSeq,
    ];
    expect(new Set(s).size).toBe(3);
    expect(s).toEqual([...s].sort((x, y) => x - y));
  });

  it("encolar con un id que ya es de otro usuario falla y no pisa el item de A", async () => {
    const nombre = nuevoNombre();
    const a = await abrir(nombre, A);
    const b = await abrir(nombre, B);
    const id = "11111111-1111-4111-8111-111111111111";
    const deA = await a.encolar({ ...escaneo("de-a"), id });
    await expect(b.encolar({ ...escaneo("de-b"), id })).rejects.toThrow(
      /otro usuario/i,
    );
    expect(await a.obtener(id)).toEqual(deA);
    expect(await b.listar()).toEqual([]);
  });

  it("un lote con un id ajeno falla entero: ni la novedad ni los demas items se guardan", async () => {
    const nombre = nuevoNombre();
    const a = await abrir(nombre, A);
    const b = await abrir(nombre, B);
    const id = "22222222-2222-4222-8222-222222222222";
    await a.encolar({ ...escaneo(), id });
    await expect(
      b.encolarLote(
        [
          { ...novedad, id: "33333333-3333-4333-8333-333333333333" },
          { ...escaneo(), id },
        ],
        {},
      ),
    ).rejects.toThrow();
    expect(await b.listar()).toEqual([]);
  });

  it("usuarioId vacio no es valido (no se puede abrir un almacen sin dueno)", async () => {
    await expect(
      abrirAlmacen({ nombre: nuevoNombre(), usuarioId: "" }),
    ).rejects.toThrow(/usuario/i);
  });
});

describe("almacen por usuario: blobs de fotos", () => {
  it("los items del lote y su blob quedan marcados con el dueno", async () => {
    const a = await abrir(nuevoNombre(), A);
    const [, adj] = await a.encolarLote([novedad, adjunto], {
      1: new Blob(["foto-de-a"], { type: "image/jpeg" }),
    });
    expect(adj.duenoId).toBe(A);
    expect((await a.leerBlob(adj.id))?.size).toBe("foto-de-a".length);
  });

  it("B no puede leer el blob de una foto de A", async () => {
    const nombre = nuevoNombre();
    const a = await abrir(nombre, A);
    const b = await abrir(nombre, B);
    const [, adj] = await a.encolarLote([novedad, adjunto], {
      1: new Blob(["foto-de-a"], { type: "image/jpeg" }),
    });
    expect(await b.leerBlob(adj.id)).toBeUndefined();
    expect((await a.leerBlob(adj.id))?.size).toBe("foto-de-a".length);
  });

  it("B no puede borrar el blob de A (eliminar con el id de A es un no-op)", async () => {
    const nombre = nuevoNombre();
    const a = await abrir(nombre, A);
    const b = await abrir(nombre, B);
    const [, adj] = await a.encolarLote([novedad, adjunto], {
      1: new Blob(["x"], { type: "image/jpeg" }),
    });
    await b.eliminar(adj.id);
    expect(await a.leerBlob(adj.id)).toBeDefined();
    expect(await a.obtener(adj.id)).toBeDefined();
  });

  it("al eliminar un adjunto propio se borra su blob", async () => {
    const a = await abrir(nuevoNombre(), A);
    const [, adj] = await a.encolarLote([novedad, adjunto], {
      1: new Blob(["x"], { type: "image/jpeg" }),
    });
    await a.eliminar(adj.id);
    expect(await a.leerBlob(adj.id)).toBeUndefined();
  });
});

describe("almacen por usuario: cache offline", () => {
  it("B nunca lee el cache de A (misma clave, distinto usuario)", async () => {
    const nombre = nuevoNombre();
    const a = await abrir(nombre, A);
    const b = await abrir(nombre, B);
    await a.escribirCache("inicio", { objetivos: ["Planta de A"] });
    expect(await b.leerCache("inicio")).toBeUndefined();
    expect((await a.leerCache("inicio"))?.valor).toEqual({
      objetivos: ["Planta de A"],
    });
  });

  it("escribir el cache de B no pisa el de A", async () => {
    const nombre = nuevoNombre();
    const a = await abrir(nombre, A);
    const b = await abrir(nombre, B);
    await a.escribirCache("inicio", "de-a");
    await b.escribirCache("inicio", "de-b");
    expect((await a.leerCache("inicio"))?.valor).toBe("de-a");
    expect((await b.leerCache("inicio"))?.valor).toBe("de-b");
  });

  it("vaciarCache de B no borra el cache de A ni la cola de nadie", async () => {
    const nombre = nuevoNombre();
    const a = await abrir(nombre, A);
    const b = await abrir(nombre, B);
    await a.escribirCache("inicio", "de-a");
    await b.escribirCache("inicio", "de-b");
    await a.encolar(escaneo());
    await b.vaciarCache();
    expect(await b.leerCache("inicio")).toBeUndefined();
    expect((await a.leerCache("inicio"))?.valor).toBe("de-a");
    expect((await a.listar()).length).toBe(1);
  });

  it("el contador de secuencia no se puede leer como cache de usuario", async () => {
    const a = await abrir(nuevoNombre(), A);
    await a.encolar(escaneo());
    expect(await a.leerCache("_meta:seq")).toBeUndefined();
  });
});

describe("migracion desde la base v1 (items y cache sin dueno)", () => {
  type Legado = {
    cola?: Record<string, unknown>[];
    blobs?: Record<string, Blob>;
    cache?: Record<string, unknown>;
  };

  /** Crea una base con el esquema v1 exacto del release anterior. */
  async function crearV1(nombre: string, datos: Legado) {
    const db = await openDB(nombre, 1, {
      upgrade(base) {
        const cola = base.createObjectStore("cola", { keyPath: "id" });
        cola.createIndex("por_seq", "creadoSeq");
        base.createObjectStore("blobs");
        base.createObjectStore("cache");
      },
    });
    for (const item of datos.cola ?? []) await db.put("cola", item);
    for (const [k, v] of Object.entries(datos.blobs ?? {})) {
      await db.put("blobs", v, k);
    }
    for (const [k, v] of Object.entries(datos.cache ?? {})) {
      await db.put("cache", { valor: v, guardadoEn: 1 }, k);
    }
    db.close();
  }

  const itemV1 = (id: string, seq: number) => ({
    id,
    tipo: "escaneo",
    dispositivoEn: "2026-01-10T12:00:00.000Z",
    creadoSeq: seq,
    estado: "pendiente",
    intentos: 0,
    proximoIntento: null,
    errorMotivo: null,
    payload: escaneo().payload,
  });
  const sesionDe = (userId: string) => ({
    nombre: "x",
    empresaNombre: "E",
    empresaId: "e1",
    userId,
    logoUrl: null,
  });

  it("los items sin dueno pasan al usuario de la sesion cacheada y solo a el", async () => {
    const nombre = nuevoNombre();
    await crearV1(nombre, {
      cola: [itemV1("i1", 1), itemV1("i2", 2)],
      cache: {
        sesion: sesionDe(A),
        inicio: { objetivos: ["Planta"] },
        _meta: 1,
      },
    });
    const b = await abrir(nombre, B);
    expect(await b.listar()).toEqual([]);
    expect(await b.leerCache("inicio")).toBeUndefined();
    expect(await b.leerCache("sesion")).toBeUndefined();
    const a = await abrir(nombre, A);
    expect((await a.listar()).map((i) => [i.id, i.duenoId])).toEqual([
      ["i1", A],
      ["i2", A],
    ]);
    expect((await a.leerCache("inicio"))?.valor).toEqual({
      objetivos: ["Planta"],
    });
    expect(
      (await a.leerCache<{ userId: string }>("sesion"))?.valor.userId,
    ).toBe(A);
  });

  it("sin sesion cacheada los items quedan en cuarentena: nadie los ve ni los envia, pero siguen guardados", async () => {
    const nombre = nuevoNombre();
    await crearV1(nombre, { cola: [itemV1("i1", 1)] });
    const a = await abrir(nombre, A);
    const b = await abrir(nombre, B);
    expect(await a.listar()).toEqual([]);
    expect(await b.listar()).toEqual([]);
    expect(await a.obtener("i1")).toBeUndefined();
    // sigue en disco (no se descarta sin ack)
    const crudo = await openDB(nombre);
    const guardado = await crudo.get("cola", "i1");
    crudo.close();
    expect(guardado).toMatchObject({ id: "i1", duenoId: "" });
  });

  it("el cache legado sin sesion se descarta (se regenera con conexion) y la cola no", async () => {
    const nombre = nuevoNombre();
    await crearV1(nombre, {
      cola: [itemV1("i1", 1)],
      cache: { inicio: { secreto: "de alguien" } },
    });
    const crudo0 = await abrir(nombre, A);
    expect(await crudo0.leerCache("inicio")).toBeUndefined();
    const crudo = await openDB(nombre);
    const claves = await crudo.getAllKeys("cache");
    crudo.close();
    expect(claves.filter((k) => !String(k).startsWith("_meta:"))).toEqual([]);
  });

  it("los blobs legados siguen a su item: el dueno los lee, otro usuario no", async () => {
    const nombre = nuevoNombre();
    const adj = {
      ...itemV1("adj1", 2),
      tipo: "adjunto",
      payload: { novedadId: "n", empresaId: "e" },
    };
    await crearV1(nombre, {
      cola: [adj],
      blobs: { adj1: new Blob(["foto-legada"], { type: "image/jpeg" }) },
      cache: { sesion: sesionDe(A) },
    });
    const b = await abrir(nombre, B);
    expect(await b.leerBlob("adj1")).toBeUndefined();
    const a = await abrir(nombre, A);
    expect((await a.leerBlob("adj1"))?.size).toBe("foto-legada".length);
  });

  it("conserva el contador de secuencia legado", async () => {
    const nombre = nuevoNombre();
    await crearV1(nombre, {
      cola: [itemV1("i1", 7)],
      cache: { sesion: sesionDe(A), "_meta:seq": 7 },
    });
    const a = await abrir(nombre, A);
    expect((await a.encolar(escaneo())).creadoSeq).toBe(8);
  });

  it("migrar dos veces (reabrir) es idempotente", async () => {
    const nombre = nuevoNombre();
    await crearV1(nombre, {
      cola: [itemV1("i1", 1)],
      cache: { sesion: sesionDe(A) },
    });
    (await abrirAlmacen({ nombre, usuarioId: A })).cerrar();
    const a = await abrir(nombre, A);
    expect((await a.listar()).length).toBe(1);
  });
});
