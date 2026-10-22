import { openDB, type DBSchema, type IDBPDatabase } from "idb";

import type { ItemCola } from "../domain/cola";

/**
 * Almacen IndexedDB de la cola offline (design: stores `cola`, `blobs`, `cache`).
 * La cola NUNCA se descarta sin ack del servidor (R6.7): solo `eliminar` quita items y lo
 * llama el procesador despues del ack.
 */

type EntradaCache = { valor: unknown; guardadoEn: number };

interface EsquemaOffline extends DBSchema {
  cola: {
    key: string;
    value: ItemCola;
    indexes: { por_seq: number };
  };
  blobs: { key: string; value: Blob };
  cache: { key: string; value: EntradaCache };
}

/** Contador de creadoSeq. Vive en el store `cache` pero `vaciarCache` lo respeta. */
const CLAVE_SEQ = "_meta:seq";
const PREFIJO_META = "_meta:";

type Distribuido<T> = T extends ItemCola
  ? Omit<
      T,
      | "id"
      | "creadoSeq"
      | "estado"
      | "intentos"
      | "proximoIntento"
      | "errorMotivo"
    > & {
      /** Si se informa y ya existe un item con ese id, no se duplica. */
      id?: string;
    }
  : never;

/** Operacion a encolar: el almacen completa id, secuencia y estado inicial. */
export type NuevaOperacion = Distribuido<ItemCola>;

export type Almacen = {
  encolar(op: NuevaOperacion): Promise<ItemCola>;
  /**
   * Encola varias operaciones y sus blobs en UNA transaccion: o queda todo (la novedad con
   * sus fotos) o nada. `blobs` indexa por posicion en `ops`.
   */
  encolarLote(
    ops: NuevaOperacion[],
    blobs: Record<number, Blob>,
  ): Promise<ItemCola[]>;
  listar(): Promise<ItemCola[]>;
  obtener(id: string): Promise<ItemCola | undefined>;
  /** Solo actualiza un item que todavia existe (no resucita uno ya confirmado). */
  actualizar(item: ItemCola): Promise<void>;
  /** Quita el item y su blob. Solo despues del ack del servidor. */
  eliminar(id: string): Promise<void>;
  leerBlob(id: string): Promise<Blob | undefined>;
  leerCache<T = unknown>(
    clave: string,
  ): Promise<{ valor: T; guardadoEn: number } | undefined>;
  escribirCache(clave: string, valor: unknown): Promise<void>;
  /** Borra el cache de datos; la cola y su contador no se tocan. */
  vaciarCache(): Promise<void>;
  cerrar(): void;
};

export const NOMBRE_DB = "vigilancia-offline";
const VERSION = 1;

export async function abrirAlmacen(
  opciones: { nombre?: string } = {},
): Promise<Almacen> {
  const db: IDBPDatabase<EsquemaOffline> = await openDB<EsquemaOffline>(
    opciones.nombre ?? NOMBRE_DB,
    VERSION,
    {
      upgrade(base) {
        const cola = base.createObjectStore("cola", { keyPath: "id" });
        cola.createIndex("por_seq", "creadoSeq");
        base.createObjectStore("blobs");
        base.createObjectStore("cache");
      },
    },
  );

  async function encolarLote(
    ops: NuevaOperacion[],
    blobs: Record<number, Blob>,
  ): Promise<ItemCola[]> {
    if (ops.length === 0) return [];
    const tx = db.transaction(["cola", "blobs", "cache"], "readwrite");
    const cola = tx.objectStore("cola");
    const almacenBlobs = tx.objectStore("blobs");
    const cache = tx.objectStore("cache");
    let seq = ((await cache.get(CLAVE_SEQ))?.valor as number | undefined) ?? 0;
    const resultado: ItemCola[] = [];
    for (const [i, op] of ops.entries()) {
      const id = op.id ?? crypto.randomUUID();
      const existente = await cola.get(id);
      if (existente) {
        resultado.push(existente);
        continue;
      }
      seq += 1;
      const item = {
        ...op,
        id,
        creadoSeq: seq,
        estado: "pendiente",
        intentos: 0,
        proximoIntento: null,
        errorMotivo: null,
      } as ItemCola;
      await cola.put(item);
      const blob = blobs[i];
      if (blob) await almacenBlobs.put(blob, id);
      resultado.push(item);
    }
    await cache.put({ valor: seq, guardadoEn: Date.now() }, CLAVE_SEQ);
    await tx.done;
    return resultado;
  }

  return {
    encolar: async (op) => (await encolarLote([op], {}))[0],
    encolarLote,
    async listar() {
      return db.getAllFromIndex("cola", "por_seq");
    },
    obtener: (id) => db.get("cola", id),
    async actualizar(item) {
      const tx = db.transaction("cola", "readwrite");
      if (await tx.store.get(item.id)) await tx.store.put(item);
      await tx.done;
    },
    async eliminar(id) {
      const tx = db.transaction(["cola", "blobs"], "readwrite");
      await Promise.all([
        tx.objectStore("cola").delete(id),
        tx.objectStore("blobs").delete(id),
        tx.done,
      ]);
    },
    leerBlob: (id) => db.get("blobs", id),
    async leerCache<T>(clave: string) {
      const e = await db.get("cache", clave);
      return e ? { valor: e.valor as T, guardadoEn: e.guardadoEn } : undefined;
    },
    async escribirCache(clave, valor) {
      await db.put("cache", { valor, guardadoEn: Date.now() }, clave);
    },
    async vaciarCache() {
      const tx = db.transaction("cache", "readwrite");
      const claves = await tx.store.getAllKeys();
      await Promise.all([
        ...claves
          .filter((k) => !String(k).startsWith(PREFIJO_META))
          .map((k) => tx.store.delete(k)),
        tx.done,
      ]);
    },
    cerrar: () => db.close(),
  };
}
