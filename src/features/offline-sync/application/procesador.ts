import {
  aplicarFalla,
  siguienteAccion,
  type ClaseFalla,
  type ItemCola,
} from "../domain/cola";
import type { Almacen } from "../infrastructure/almacen-idb";

export type ResultadoTransporte =
  | { ok: true; resultado?: unknown }
  | { ok: false; clase: ClaseFalla; motivo: string };

/** Envia UN item al servidor y clasifica el resultado. No decide reintentos ni orden. */
export type Transporte = (
  item: ItemCola,
  ctx: {
    almacen: Almacen;
    /** Hora del reloj del dispositivo al enviar (para el desfasaje de reloj, R4.7). */
    enviadoEn: string;
  },
) => Promise<ResultadoTransporte>;

/** Exclusion mutua entre pestanas: si otra tiene el candado, no se espera ni se ejecuta. */
export type Candado = <T>(
  fn: () => Promise<T>,
) => Promise<{ ejecutado: true; valor: T } | { ejecutado: false }>;

export function crearCandadoMemoria(): Candado {
  let ocupado = false;
  return async (fn) => {
    if (ocupado) return { ejecutado: false };
    ocupado = true;
    try {
      return { ejecutado: true, valor: await fn() };
    } finally {
      ocupado = false;
    }
  };
}

type LocksApi = {
  request(
    nombre: string,
    opciones: { ifAvailable: boolean },
    cb: (lock: object | null) => Promise<unknown>,
  ): Promise<unknown>;
};

/**
 * Web Locks API (R6.4): una sola pestana procesa la cola a la vez. Sin la API se ejecuta
 * igual; la idempotencia por UUID del servidor evita duplicados.
 */
export function crearCandadoWebLocks(
  nombre: string,
  locks: LocksApi | undefined = typeof navigator === "undefined"
    ? undefined
    : (navigator as unknown as { locks?: LocksApi }).locks,
): Candado {
  return async <T>(fn: () => Promise<T>) => {
    if (!locks) return { ejecutado: true as const, valor: await fn() };
    const r = (await locks.request(
      nombre,
      { ifAvailable: true },
      async (lock) =>
        lock ? { ejecutado: true as const, valor: await fn() } : null,
    )) as { ejecutado: true; valor: T } | null;
    return r ?? { ejecutado: false as const };
  };
}

export type ResultadoPasada = {
  /** true = otra pestana ya estaba procesando. */
  omitido: boolean;
  enviados: number;
  errores: number;
  /** Epoch ms del proximo reintento programado; null = nada por esperar. */
  esperaHasta: number | null;
};

export async function procesarCola(p: {
  almacen: Almacen;
  transporte: Transporte;
  candado: Candado;
  ahora?: () => number;
  /**
   * true si la sesion con la que se enviaria es la del dueno de `almacen`. Se consulta antes
   * de cada envio; sin esta funcion se asume vigente.
   */
  sesionVigente?: () => boolean;
  alConfirmar?: (item: ItemCola, resultado: unknown) => void;
  alFallar?: (item: ItemCola, clase: ClaseFalla, motivo: string) => void;
}): Promise<ResultadoPasada> {
  const ahora = p.ahora ?? Date.now;
  const r = await p.candado(async () => {
    const res: ResultadoPasada = {
      omitido: false,
      enviados: 0,
      errores: 0,
      esperaHasta: null,
    };
    // Con el candado en mano nadie mas esta enviando: un 'enviando' es de un cierre abrupto.
    for (const i of await p.almacen.listar()) {
      if (i.estado === "enviando") {
        await p.almacen.actualizar({ ...i, estado: "pendiente" });
      }
    }
    for (;;) {
      const items = await p.almacen.listar();
      const accion = siguienteAccion(items, ahora());
      if (accion.accion === "nada") return res;
      if (accion.accion === "esperar") {
        res.esperaHasta = accion.hasta;
        return res;
      }
      // La sesion del navegador (la que firma el envio) tiene que seguir siendo la del dueno
      // de la cola: si otro usuario inicio sesion, no se manda nada con su identidad.
      if (p.sesionVigente && !p.sesionVigente()) return res;
      const item = accion.item;
      const rechazada = dependenciaRechazada(item, items);
      if (rechazada) {
        const fallido = aplicarFalla(item, "permanente", rechazada, ahora());
        await p.almacen.actualizar(fallido);
        res.errores += 1;
        p.alFallar?.(fallido, "permanente", rechazada);
        continue;
      }
      await p.almacen.actualizar({ ...item, estado: "enviando" });
      let envio: ResultadoTransporte;
      try {
        envio = await p.transporte(item, {
          almacen: p.almacen,
          enviadoEn: new Date(ahora()).toISOString(),
        });
      } catch (e) {
        envio = {
          ok: false,
          clase: "reintentable",
          motivo: e instanceof Error ? e.message : "red",
        };
      }
      if (envio.ok) {
        // Recien con el ack se descarta (R6.7).
        await p.almacen.eliminar(item.id);
        res.enviados += 1;
        p.alConfirmar?.(item, envio.resultado);
        continue;
      }
      const fallido = aplicarFalla(item, envio.clase, envio.motivo, ahora());
      await p.almacen.actualizar(fallido);
      if (envio.clase === "permanente") res.errores += 1;
      p.alFallar?.(fallido, envio.clase, envio.motivo);
    }
  });
  return r.ejecutado
    ? r.valor
    : { omitido: true, enviados: 0, errores: 0, esperaHasta: null };
}

/** Una foto no tiene sentido si su novedad fue rechazada. */
function dependenciaRechazada(item: ItemCola, items: ItemCola[]) {
  if (item.tipo !== "adjunto") return null;
  const novedad = items.find(
    (i) => i.tipo === "novedad" && i.id === item.payload.novedadId,
  );
  return novedad?.estado === "error" ? "novedad_rechazada" : null;
}
