import {
  openDB,
  type DBSchema,
  type IDBPDatabase,
  type IDBPTransaction,
  type StoreNames,
} from "idb";

import type { ItemCola } from "../domain/cola";

/**
 * Almacen IndexedDB de la cola offline (design: stores `cola`, `blobs`, `cache`).
 * La cola NUNCA se descarta sin ack del servidor (R6.7): solo `eliminar` quita items y lo
 * llama el procesador despues del ack.
 *
 * POR USUARIO: la base se comparte entre las personas que usan el dispositivo, pero cada
 * almacen se abre para UN usuario (`sub` de la sesion). Items, blobs y cache llevan el id del
 * dueno y todas las operaciones se limitan a el: otro usuario no los lista, no los lee, no
 * los modifica ni los borra, y el procesador (que solo ve `listar()`) jamas los envia con una
 * sesion ajena. Lo de otro usuario sigue guardado hasta que su dueno vuelva y sincronice.
 */

type EntradaCache = { valor: unknown; guardadoEn: number };
type EntradaBlob = { duenoId: string; blob: Blob };

interface EsquemaOffline extends DBSchema {
  cola: {
    key: string;
    value: ItemCola;
    indexes: { por_seq: number };
  };
  blobs: { key: string; value: EntradaBlob };
  cache: { key: string; value: EntradaCache };
}

/** Contador de creadoSeq (global, no por usuario: define un FIFO unico). */
const CLAVE_SEQ = "_meta:seq";
const PREFIJO_META = "_meta:";

/**
 * Dueno de lo que vino de la version 1 sin que se pueda atribuir a nadie (cuarentena):
 * nunca coincide con un usuario real (abrirAlmacen rechaza el id vacio), asi que nadie lo ve
 * ni lo envia, pero tampoco se borra.
 */
const HUERFANO = "";

const claveCache = (usuarioId: string, clave: string) =>
  `u:${usuarioId}:${clave}`;

type Distribuido<T> = T extends ItemCola
  ? Omit<
      T,
      | "id"
      | "duenoId"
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

/** Operacion a encolar: el almacen completa id, dueno, secuencia y estado inicial. */
export type NuevaOperacion = Distribuido<ItemCola>;

export type Almacen = {
  /** Usuario al que pertenece esta vista del almacen. */
  readonly usuarioId: string;
  encolar(op: NuevaOperacion): Promise<ItemCola>;
  /**
   * Encola varias operaciones y sus blobs en UNA transaccion: o queda todo (la novedad con
   * sus fotos) o nada. `blobs` indexa por posicion en `ops`.
   */
  encolarLote(
    ops: NuevaOperacion[],
    blobs: Record<number, Blob>,
  ): Promise<ItemCola[]>;
  /** Items DEL USUARIO, en orden de captura. */
  listar(): Promise<ItemCola[]>;
  obtener(id: string): Promise<ItemCola | undefined>;
  /** Solo actualiza un item propio que todavia existe (no resucita uno ya confirmado). */
  actualizar(item: ItemCola): Promise<void>;
  /** Quita el item propio y su blob. Solo despues del ack del servidor. */
  eliminar(id: string): Promise<void>;
  leerBlob(id: string): Promise<Blob | undefined>;
  leerCache<T = unknown>(
    clave: string,
  ): Promise<{ valor: T; guardadoEn: number } | undefined>;
  escribirCache(clave: string, valor: unknown): Promise<void>;
  /** Borra el cache de datos del usuario; la cola y su contador no se tocan. */
  vaciarCache(): Promise<void>;
  cerrar(): void;
};

export const NOMBRE_DB = "vigilancia-offline";
const VERSION = 2;

type TxVersion = IDBPTransaction<
  EsquemaOffline,
  StoreNames<EsquemaOffline>[],
  "versionchange"
>;

/**
 * v1 -> v2. La v1 no guardaba dueno. Los items (y sus blobs) se atribuyen al usuario de la
 * sesion cacheada, que es el unico dato disponible sobre quien uso el dispositivo; si no hay
 * sesion cacheada quedan en cuarentena (HUERFANO). El cache de datos legado (inicio, sesion)
 * pasa al mismo usuario o, sin dueno conocido, se descarta: se regenera con conexion y
 * mostrarselo a otra persona seria una fuga.
 */
async function migrarV1(tx: TxVersion) {
  const cola = tx.objectStore("cola");
  const blobs = tx.objectStore("blobs");
  const cache = tx.objectStore("cache");

  const sesion = (await cache.get("sesion"))?.valor as
    { userId?: unknown } | undefined;
  const dueno =
    typeof sesion?.userId === "string" && sesion.userId !== ""
      ? sesion.userId
      : HUERFANO;

  for (const item of await cola.getAll()) {
    await cola.put({ ...item, duenoId: dueno });
  }

  for (const clave of await blobs.getAllKeys()) {
    const legado = (await blobs.get(clave)) as unknown;
    if (legado instanceof Blob) {
      const item = await cola.get(String(clave));
      await blobs.put(
        { duenoId: item?.duenoId ?? HUERFANO, blob: legado },
        clave,
      );
    }
  }

  for (const clave of await cache.getAllKeys()) {
    if (String(clave).startsWith(PREFIJO_META)) continue;
    const entrada = await cache.get(clave);
    await cache.delete(clave);
    if (dueno !== HUERFANO && entrada) {
      await cache.put(entrada, claveCache(dueno, String(clave)));
    }
  }
}

export async function abrirAlmacen(opciones: {
  nombre?: string;
  usuarioId: string;
}): Promise<Almacen> {
  const { usuarioId } = opciones;
  if (typeof usuarioId !== "string" || usuarioId === HUERFANO) {
    throw new Error("El almacen offline necesita el id del usuario");
  }
  const prefijoCache = claveCache(usuarioId, "");

  const db: IDBPDatabase<EsquemaOffline> = await openDB<EsquemaOffline>(
    opciones.nombre ?? NOMBRE_DB,
    VERSION,
    {
      async upgrade(base, anterior, _nueva, tx) {
        if (anterior < 1) {
          const cola = base.createObjectStore("cola", { keyPath: "id" });
          cola.createIndex("por_seq", "creadoSeq");
          base.createObjectStore("blobs");
          base.createObjectStore("cache");
        } else if (anterior < 2) {
          try {
            await migrarV1(tx);
          } catch (e) {
            tx.abort();
            throw e;
          }
        }
      },
    },
  );

  const esMio = (item: ItemCola | undefined): item is ItemCola =>
    item !== undefined && item.duenoId === usuarioId;

  async function encolarLote(
    ops: NuevaOperacion[],
    blobs: Record<number, Blob>,
  ): Promise<ItemCola[]> {
    if (ops.length === 0) return [];
    const tx = db.transaction(["cola", "blobs", "cache"], "readwrite");
    const cola = tx.objectStore("cola");
    const almacenBlobs = tx.objectStore("blobs");
    const cache = tx.objectStore("cache");
    // Antes de escribir nada: un id que ya es de otro usuario cancela todo el lote.
    for (const op of ops) {
      const previo = op.id ? await cola.get(op.id) : undefined;
      if (previo && !esMio(previo)) {
        tx.abort();
        await tx.done.catch(() => undefined);
        throw new Error("El id ya pertenece a otro usuario del dispositivo");
      }
    }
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
        duenoId: usuarioId,
        creadoSeq: seq,
        estado: "pendiente",
        intentos: 0,
        proximoIntento: null,
        errorMotivo: null,
      } as ItemCola;
      await cola.put(item);
      const blob = blobs[i];
      if (blob) await almacenBlobs.put({ duenoId: usuarioId, blob }, id);
      resultado.push(item);
    }
    await cache.put({ valor: seq, guardadoEn: Date.now() }, CLAVE_SEQ);
    await tx.done;
    return resultado;
  }

  return {
    usuarioId,
    encolar: async (op) => (await encolarLote([op], {}))[0],
    encolarLote,
    async listar() {
      return (await db.getAllFromIndex("cola", "por_seq")).filter(esMio);
    },
    async obtener(id) {
      const item = await db.get("cola", id);
      return esMio(item) ? item : undefined;
    },
    async actualizar(item) {
      const tx = db.transaction("cola", "readwrite");
      if (esMio(await tx.store.get(item.id))) {
        // El dueno no se puede cambiar desde fuera.
        await tx.store.put({ ...item, duenoId: usuarioId });
      }
      await tx.done;
    },
    async eliminar(id) {
      const tx = db.transaction(["cola", "blobs"], "readwrite");
      const cola = tx.objectStore("cola");
      const blobs = tx.objectStore("blobs");
      if (esMio(await cola.get(id))) await cola.delete(id);
      if ((await blobs.get(id))?.duenoId === usuarioId) await blobs.delete(id);
      await tx.done;
    },
    async leerBlob(id) {
      const entrada = await db.get("blobs", id);
      return entrada?.duenoId === usuarioId ? entrada.blob : undefined;
    },
    async leerCache<T>(clave: string) {
      const e = await db.get("cache", claveCache(usuarioId, clave));
      return e ? { valor: e.valor as T, guardadoEn: e.guardadoEn } : undefined;
    },
    async escribirCache(clave, valor) {
      await db.put(
        "cache",
        { valor, guardadoEn: Date.now() },
        claveCache(usuarioId, clave),
      );
    },
    async vaciarCache() {
      const tx = db.transaction("cache", "readwrite");
      const claves = await tx.store.getAllKeys();
      await Promise.all([
        ...claves
          .filter((k) => String(k).startsWith(prefijoCache))
          .map((k) => tx.store.delete(k)),
        tx.done,
      ]);
    },
    cerrar: () => db.close(),
  };
}
