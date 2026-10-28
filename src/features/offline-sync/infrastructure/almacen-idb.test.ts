// @vitest-environment node
import "fake-indexeddb/auto";

import { afterEach, describe, expect, it } from "vitest";

import { abrirAlmacen, type Almacen } from "./almacen-idb";

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

let contador = 0;
const nuevoNombre = () => `vigilancia-test-${++contador}`;
const USUARIO = "uuuuuuuu-uuuu-4uuu-8uuu-uuuuuuuuuuuu";
const abiertos: Almacen[] = [];
async function abrir(nombre: string) {
  const a = await abrirAlmacen({ nombre, usuarioId: USUARIO });
  abiertos.push(a);
  return a;
}
afterEach(() => {
  abiertos.splice(0).forEach((a) => a.cerrar());
});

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

describe("almacen IndexedDB: encolar (R6.2)", () => {
  it("encolar 3 escaneos genera 3 UUID v4 distintos", async () => {
    const a = await abrir(nuevoNombre());
    const items = [
      await a.encolar(escaneo("a")),
      await a.encolar(escaneo("b")),
      await a.encolar(escaneo("c")),
    ];
    expect(new Set(items.map((i) => i.id)).size).toBe(3);
    for (const i of items) expect(i.id).toMatch(UUID_V4);
    expect((await a.listar()).length).toBe(3);
  });

  it("asigna creadoSeq creciente y listar devuelve en orden de captura", async () => {
    const a = await abrir(nuevoNombre());
    const x = await a.encolar(escaneo("x"));
    const y = await a.encolar(escaneo("y"));
    const z = await a.encolar(escaneo("z"));
    expect([x.creadoSeq, y.creadoSeq, z.creadoSeq]).toEqual([1, 2, 3]);
    const lista = await a.listar();
    expect(lista.map((i) => i.id)).toEqual([x.id, y.id, z.id]);
  });

  it("listar ordena por creadoSeq y no por id (ids en orden inverso al de captura)", async () => {
    const a = await abrir(nuevoNombre());
    const ids = [
      "ffffffff-ffff-4fff-8fff-ffffffffffff",
      "88888888-8888-4888-8888-888888888888",
      "00000000-0000-4000-8000-000000000000",
    ];
    for (const id of ids) await a.encolar({ ...escaneo(), id });
    expect((await a.listar()).map((i) => i.id)).toEqual(ids);
  });

  it("el item nace pendiente, sin intentos ni error", async () => {
    const a = await abrir(nuevoNombre());
    const i = await a.encolar(escaneo());
    expect(i).toMatchObject({
      estado: "pendiente",
      intentos: 0,
      proximoIntento: null,
      errorMotivo: null,
      dispositivoEn: "2026-01-10T12:00:00.000Z",
    });
  });

  it("encolar con el mismo id dos veces deja un solo item (doble toque)", async () => {
    const a = await abrir(nuevoNombre());
    const id = "11111111-1111-4111-8111-111111111111";
    const uno = await a.encolar({ ...escaneo(), id });
    const dos = await a.encolar({ ...escaneo("otro"), id });
    expect(dos).toEqual(uno);
    expect((await a.listar()).length).toBe(1);
  });

  it("encolados en paralelo reciben secuencias distintas y sin huecos", async () => {
    const a = await abrir(nuevoNombre());
    const items = await Promise.all(
      Array.from({ length: 10 }, (_, i) => a.encolar(escaneo(`t${i}`))),
    );
    expect(items.map((i) => i.creadoSeq).sort((p, q) => p - q)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
  });
});

describe("almacen IndexedDB: persistencia (R6.7)", () => {
  it("la cola persiste tras cerrar y reabrir la base (cierre de la app)", async () => {
    const nombre = nuevoNombre();
    const a1 = await abrirAlmacen({ nombre, usuarioId: USUARIO });
    const i = await a1.encolar(escaneo("persistente"));
    a1.cerrar();
    const a2 = await abrir(nombre);
    const lista = await a2.listar();
    expect(lista).toEqual([i]);
  });

  it("creadoSeq sigue creciendo tras reabrir y tras vaciar la cola (nunca se reusa)", async () => {
    const nombre = nuevoNombre();
    const a1 = await abrirAlmacen({ nombre, usuarioId: USUARIO });
    const i1 = await a1.encolar(escaneo("a"));
    const i2 = await a1.encolar(escaneo("b"));
    await a1.eliminar(i1.id);
    await a1.eliminar(i2.id);
    a1.cerrar();
    const a2 = await abrir(nombre);
    const i3 = await a2.encolar(escaneo("c"));
    expect(i3.creadoSeq).toBe(3);
  });

  it("actualizar persiste el nuevo estado", async () => {
    const nombre = nuevoNombre();
    const a1 = await abrirAlmacen({ nombre, usuarioId: USUARIO });
    const i = await a1.encolar(escaneo());
    await a1.actualizar({
      ...i,
      estado: "error",
      intentos: 2,
      errorMotivo: "sin_turno",
    });
    a1.cerrar();
    const a2 = await abrir(nombre);
    expect(await a2.obtener(i.id)).toMatchObject({
      estado: "error",
      intentos: 2,
      errorMotivo: "sin_turno",
    });
  });

  it("eliminar quita solo el item indicado", async () => {
    const a = await abrir(nuevoNombre());
    const x = await a.encolar(escaneo("x"));
    const y = await a.encolar(escaneo("y"));
    await a.eliminar(x.id);
    expect((await a.listar()).map((i) => i.id)).toEqual([y.id]);
    expect(await a.obtener(x.id)).toBeUndefined();
  });

  it("actualizar un item inexistente no lo resucita", async () => {
    const a = await abrir(nuevoNombre());
    const i = await a.encolar(escaneo());
    await a.eliminar(i.id);
    await a.actualizar({ ...i, intentos: 9 });
    expect(await a.obtener(i.id)).toBeUndefined();
  });
});

describe("almacen IndexedDB: lote atomico con fotos (blobs)", () => {
  const novedad = {
    tipo: "novedad" as const,
    dispositivoEn: "2026-01-10T12:00:00.000Z",
    payload: {
      objetivoId: "obj",
      tipoId: "tipo",
      texto: "algo paso",
      adjuntosDeclarados: 2,
      lat: null,
      lng: null,
      precisionM: null,
    },
  };

  it("guarda la novedad, sus adjuntos y los blobs juntos, en orden", async () => {
    const a = await abrir(nuevoNombre());
    const foto1 = new Blob(["uno"], { type: "image/jpeg" });
    const foto2 = new Blob(["dos-dos"], { type: "image/jpeg" });
    const [nov, adj1, adj2] = await a.encolarLote(
      [
        novedad,
        {
          tipo: "adjunto",
          dispositivoEn: novedad.dispositivoEn,
          payload: { novedadId: "se-completa", empresaId: "emp" },
        },
        {
          tipo: "adjunto",
          dispositivoEn: novedad.dispositivoEn,
          payload: { novedadId: "se-completa", empresaId: "emp" },
        },
      ],
      { 1: foto1, 2: foto2 },
    );
    expect([nov.tipo, adj1.tipo, adj2.tipo]).toEqual([
      "novedad",
      "adjunto",
      "adjunto",
    ]);
    expect(nov.creadoSeq).toBeLessThan(adj1.creadoSeq);
    expect(adj1.creadoSeq).toBeLessThan(adj2.creadoSeq);
    const b1 = await a.leerBlob(adj1.id);
    const b2 = await a.leerBlob(adj2.id);
    expect(b1?.size).toBe(foto1.size);
    expect(b1?.type).toBe("image/jpeg");
    expect(b2?.size).toBe(foto2.size);
    expect(await a.leerBlob(nov.id)).toBeUndefined();
  });

  it("los blobs sobreviven al cierre de la app (fotos no se pierden)", async () => {
    const nombre = nuevoNombre();
    const a1 = await abrirAlmacen({ nombre, usuarioId: USUARIO });
    const [, adj] = await a1.encolarLote(
      [
        novedad,
        {
          tipo: "adjunto",
          dispositivoEn: novedad.dispositivoEn,
          payload: { novedadId: "n", empresaId: "e" },
        },
      ],
      { 1: new Blob(["contenido"], { type: "image/jpeg" }) },
    );
    a1.cerrar();
    const a2 = await abrir(nombre);
    const blob = await a2.leerBlob(adj.id);
    expect(blob?.size).toBe("contenido".length);
  });

  it("eliminar un adjunto borra tambien su blob", async () => {
    const a = await abrir(nuevoNombre());
    const [, adj] = await a.encolarLote(
      [
        novedad,
        {
          tipo: "adjunto",
          dispositivoEn: novedad.dispositivoEn,
          payload: { novedadId: "n", empresaId: "e" },
        },
      ],
      { 1: new Blob(["x"], { type: "image/jpeg" }) },
    );
    await a.eliminar(adj.id);
    expect(await a.leerBlob(adj.id)).toBeUndefined();
  });

  it("un lote repetido con los mismos ids no duplica items ni pisa los blobs", async () => {
    const a = await abrir(nuevoNombre());
    const ids = {
      n: "22222222-2222-4222-8222-222222222222",
      a: "33333333-3333-4333-8333-333333333333",
    };
    const lote = () =>
      a.encolarLote(
        [
          { ...novedad, id: ids.n },
          {
            tipo: "adjunto" as const,
            id: ids.a,
            dispositivoEn: novedad.dispositivoEn,
            payload: { novedadId: ids.n, empresaId: "e" },
          },
        ],
        { 1: new Blob(["original"], { type: "image/jpeg" }) },
      );
    await lote();
    await a.encolarLote(
      [
        { ...novedad, id: ids.n },
        {
          tipo: "adjunto",
          id: ids.a,
          dispositivoEn: novedad.dispositivoEn,
          payload: { novedadId: ids.n, empresaId: "e" },
        },
      ],
      { 1: new Blob(["otro-contenido-distinto"], { type: "image/jpeg" }) },
    );
    expect((await a.listar()).length).toBe(2);
    expect((await a.leerBlob(ids.a))?.size).toBe("original".length);
  });

  it("un lote vacio no hace nada", async () => {
    const a = await abrir(nuevoNombre());
    expect(await a.encolarLote([], {})).toEqual([]);
    expect(await a.listar()).toEqual([]);
  });
});

describe("almacen IndexedDB: cache offline (objetivos, puntos, ejecuciones, tipos, turno)", () => {
  it("escribe y lee valores por clave, con la fecha de guardado", async () => {
    const a = await abrir(nuevoNombre());
    await a.escribirCache("objetivos", [{ id: "o1", nombre: "Planta" }]);
    const c = await a.leerCache<{ id: string; nombre: string }[]>("objetivos");
    expect(c?.valor).toEqual([{ id: "o1", nombre: "Planta" }]);
    expect(typeof c?.guardadoEn).toBe("number");
  });

  it("una clave inexistente devuelve undefined", async () => {
    const a = await abrir(nuevoNombre());
    expect(await a.leerCache("nada")).toBeUndefined();
  });

  it("escribir otra vez reemplaza el valor", async () => {
    const a = await abrir(nuevoNombre());
    await a.escribirCache("turno", { objetivoId: "o1" });
    await a.escribirCache("turno", null);
    expect((await a.leerCache("turno"))?.valor).toBeNull();
  });

  it("el cache persiste tras reabrir y no se mezcla con la cola", async () => {
    const nombre = nuevoNombre();
    const a1 = await abrirAlmacen({ nombre, usuarioId: USUARIO });
    await a1.escribirCache("tipos", ["a", "b"]);
    await a1.encolar(escaneo());
    a1.cerrar();
    const a2 = await abrir(nombre);
    expect((await a2.leerCache("tipos"))?.valor).toEqual(["a", "b"]);
    expect((await a2.listar()).length).toBe(1);
  });

  it("vaciarCache no toca la cola (la cola no se descarta, R6.7)", async () => {
    const a = await abrir(nuevoNombre());
    await a.escribirCache("objetivos", [1]);
    await a.encolar(escaneo());
    await a.vaciarCache();
    expect(await a.leerCache("objetivos")).toBeUndefined();
    expect((await a.listar()).length).toBe(1);
  });

  it("vaciarCache no reinicia el contador de secuencia (el FIFO no se rompe)", async () => {
    const a = await abrir(nuevoNombre());
    await a.encolar(escaneo("a"));
    await a.encolar(escaneo("b"));
    await a.vaciarCache();
    const c = await a.encolar(escaneo("c"));
    expect(c.creadoSeq).toBe(3);
  });
});
