import type { Posicion } from "@/features/fichaje/application/ubicacion-port";

import {
  resumenCola,
  type ClaseFalla,
  type ItemCola,
  type PayloadEscaneo,
  type PayloadFichaje,
  type ResumenCola,
} from "../domain/cola";
import type { Almacen, NuevaOperacion } from "../infrastructure/almacen-idb";
import {
  procesarCola,
  type Candado,
  type ResultadoPasada,
  type Transporte,
} from "./procesador";

export type EstadoCola = {
  items: ItemCola[];
  resumen: ResumenCola;
  /** navigator.onLine (o equivalente): "puede haber red", no "hay internet". */
  online: boolean;
  sincronizando: boolean;
  /** Epoch ms de la ultima pasada de sincronizacion. */
  ultimaSync: number | null;
};

/** Que paso con un item que la UI esta esperando (respuesta en vivo). */
export type Desenlace =
  | { tipo: "confirmado"; resultado: unknown }
  /** El servidor lo rechazo (4xx): la UI lo muestra y el item se descarta. */
  | { tipo: "rechazado"; motivo: string }
  /** Sigue en la cola (sin red, en backoff o procesandolo otra pestana). */
  | { tipo: "pendiente" };

type Canal = {
  postMessage(mensaje: unknown): void;
  addEventListener(tipo: "message", fn: (e: { data: unknown }) => void): void;
  close(): void;
};

/** Todo lo que toca el navegador, inyectable para tests. */
export type EntornoCola = {
  ventana: Pick<EventTarget, "addEventListener" | "removeEventListener">;
  documento: Pick<EventTarget, "addEventListener" | "removeEventListener"> & {
    visibilityState: string;
  };
  enLinea(): boolean;
  setInterval: typeof setInterval;
  clearInterval: typeof clearInterval;
  setTimeout: typeof setTimeout;
  clearTimeout: typeof clearTimeout;
  canal?: Canal;
};

export function entornoNavegador(): EntornoCola {
  return {
    ventana: window,
    documento: document,
    enLinea: () => navigator.onLine,
    setInterval: window.setInterval.bind(window),
    clearInterval: window.clearInterval.bind(window),
    setTimeout: window.setTimeout.bind(window),
    clearTimeout: window.clearTimeout.bind(window),
    canal:
      typeof BroadcastChannel === "undefined"
        ? undefined
        : new BroadcastChannel("vigilancia-cola"),
  };
}

type ConId = { id?: string; dispositivoEn?: string };
export type DatosFichajeCola = PayloadFichaje & ConId;
export type DatosEscaneoCola = PayloadEscaneo & ConId;
export type DatosNovedadCola = ConId & {
  objetivoId: string;
  tipoId: string;
  texto: string;
  posicion: Posicion | null;
  /** Necesario para la ruta de Storage de las fotos (empresa/novedad/adjunto.jpg). */
  empresaId: string;
};

export type ColaCliente = {
  estado(): EstadoCola;
  /** Lee la cola de IndexedDB al estado (antes de derivar turno local, etc.). */
  cargar(): Promise<void>;
  suscribir(fn: (e: EstadoCola) => void): () => void;
  encolarFichaje(d: DatosFichajeCola): Promise<ItemCola>;
  encolarEscaneo(d: DatosEscaneoCola): Promise<ItemCola>;
  encolarNovedad(
    d: DatosNovedadCola,
    fotos: Blob[],
  ): Promise<{ novedad: ItemCola; adjuntos: ItemCola[] }>;
  sincronizar(): Promise<ResultadoPasada>;
  /** Encola ya hecho: intenta enviar y espera el desenlace de ESTE item. */
  enviarYEsperar(id: string): Promise<Desenlace>;
  /** Quita un item en error (y las fotos de una novedad rechazada). */
  descartar(id: string): Promise<void>;
  /** Devuelve un item en error a la cola y sincroniza. */
  reintentar(id: string): Promise<void>;
  /** Registra los disparadores (online, visibilitychange, intervalo, otras pestanas). */
  iniciar(opciones?: { intervaloMs?: number }): () => void;
};

export function crearColaCliente(p: {
  almacen: Almacen;
  transporte: Transporte;
  candado: Candado;
  entorno?: EntornoCola;
  ahora?: () => number;
  /** true si la sesion del navegador es la del dueno del almacen (ver procesarCola). */
  sesionVigente?: () => boolean;
  alConfirmar?: (item: ItemCola, resultado: unknown) => void;
  alFallar?: (item: ItemCola, clase: ClaseFalla, motivo: string) => void;
}): ColaCliente {
  const ahora = p.ahora ?? Date.now;
  const entorno = p.entorno ?? entornoNavegador();
  const escuchas = new Set<(e: EstadoCola) => void>();
  let estado: EstadoCola = {
    items: [],
    resumen: resumenCola([]),
    online: entorno.enLinea(),
    sincronizando: false,
    ultimaSync: null,
  };
  let enCurso: Promise<ResultadoPasada> | null = null;
  let activo = false;
  let temporizadorReintento: ReturnType<typeof setTimeout> | null = null;
  const esperando = new Set<string>();
  const desenlaces = new Map<string, Desenlace>();

  const emitir = () => escuchas.forEach((fn) => fn(estado));
  const cambiar = (parcial: Partial<EstadoCola>) => {
    estado = { ...estado, ...parcial };
    emitir();
  };

  async function refrescar(avisar: boolean) {
    const items = await p.almacen.listar();
    cambiar({ items, resumen: resumenCola(items) });
    if (avisar) entorno.canal?.postMessage("cambio");
  }

  const iso = (d?: string) => d ?? new Date(ahora()).toISOString();

  async function encolar(op: NuevaOperacion) {
    const item = await p.almacen.encolar(op);
    await refrescar(true);
    return item;
  }

  function programarReintento(hasta: number | null) {
    if (temporizadorReintento !== null) {
      entorno.clearTimeout(temporizadorReintento);
      temporizadorReintento = null;
    }
    if (!activo || hasta === null) return;
    temporizadorReintento = entorno.setTimeout(
      () => void sincronizar(),
      Math.max(0, hasta - ahora()),
    );
  }

  async function pasada(): Promise<ResultadoPasada> {
    cambiar({ online: entorno.enLinea() });
    if (!estado.online) {
      return { omitido: false, enviados: 0, errores: 0, esperaHasta: null };
    }
    cambiar({ sincronizando: true });
    try {
      const r = await procesarCola({
        almacen: p.almacen,
        transporte: p.transporte,
        candado: p.candado,
        ahora,
        sesionVigente: p.sesionVigente,
        alConfirmar: (item, resultado) => {
          if (esperando.has(item.id)) {
            desenlaces.set(item.id, { tipo: "confirmado", resultado });
          }
          p.alConfirmar?.(item, resultado);
        },
        alFallar: (item, clase, motivo) => {
          if (clase === "permanente" && esperando.has(item.id)) {
            desenlaces.set(item.id, { tipo: "rechazado", motivo });
          }
          p.alFallar?.(item, clase, motivo);
        },
      });
      programarReintento(r.esperaHasta);
      return r;
    } finally {
      cambiar({ sincronizando: false, ultimaSync: ahora() });
      await refrescar(true);
    }
  }

  async function sincronizar(): Promise<ResultadoPasada> {
    // Una pasada a la vez en esta pestana; la siguiente espera y revisa lo que quedo.
    while (enCurso) await enCurso.catch(() => undefined);
    const esta = pasada();
    enCurso = esta;
    try {
      return await esta;
    } finally {
      enCurso = null;
    }
  }

  async function descartar(id: string) {
    const item = await p.almacen.obtener(id);
    // Solo lo que el servidor ya rechazo: lo pendiente no se descarta sin ack (R6.7).
    if (!item || item.estado !== "error") return;
    if (item.tipo === "novedad") {
      for (const i of await p.almacen.listar()) {
        if (i.tipo === "adjunto" && i.payload.novedadId === id) {
          await p.almacen.eliminar(i.id);
        }
      }
    }
    await p.almacen.eliminar(id);
    await refrescar(true);
  }

  async function reintentar(id: string) {
    const item = await p.almacen.obtener(id);
    if (!item || item.estado !== "error") return;
    const limpio = (i: ItemCola): ItemCola => ({
      ...i,
      estado: "pendiente",
      intentos: 0,
      proximoIntento: null,
      errorMotivo: null,
    });
    await p.almacen.actualizar(limpio(item));
    if (item.tipo === "novedad") {
      for (const i of await p.almacen.listar()) {
        if (i.tipo === "adjunto" && i.payload.novedadId === id) {
          await p.almacen.actualizar(limpio(i));
        }
      }
    }
    await refrescar(true);
    await sincronizar();
  }

  return {
    estado: () => estado,
    cargar: () => refrescar(false),
    suscribir(fn) {
      escuchas.add(fn);
      return () => void escuchas.delete(fn);
    },
    encolarFichaje: ({ id, dispositivoEn, ...payload }) =>
      encolar({
        tipo: "fichaje",
        id,
        dispositivoEn: iso(dispositivoEn),
        payload,
      }),
    encolarEscaneo: ({ id, dispositivoEn, ...payload }) =>
      encolar({
        tipo: "escaneo",
        id,
        dispositivoEn: iso(dispositivoEn),
        payload,
      }),
    async encolarNovedad(datos, fotos) {
      const novedadId = datos.id ?? crypto.randomUUID();
      const previa = datos.id ? await p.almacen.obtener(datos.id) : undefined;
      if (previa && previa.tipo === "novedad") {
        // Doble envio del mismo formulario: no se vuelven a encolar las fotos.
        const adjuntos = (await p.almacen.listar()).filter(
          (i) => i.tipo === "adjunto" && i.payload.novedadId === novedadId,
        );
        return { novedad: previa, adjuntos };
      }
      const dispositivoEn = iso(datos.dispositivoEn);
      const ops: NuevaOperacion[] = [
        {
          tipo: "novedad",
          id: novedadId,
          dispositivoEn,
          payload: {
            objetivoId: datos.objetivoId,
            tipoId: datos.tipoId,
            texto: datos.texto,
            adjuntosDeclarados: fotos.length,
            lat: datos.posicion?.lat ?? null,
            lng: datos.posicion?.lng ?? null,
            precisionM: datos.posicion?.precisionM ?? null,
          },
        },
        ...fotos.map((): NuevaOperacion => ({
          tipo: "adjunto",
          dispositivoEn,
          payload: { novedadId, empresaId: datos.empresaId },
        })),
      ];
      const blobs = Object.fromEntries(fotos.map((f, i) => [i + 1, f]));
      const [novedad, ...adjuntos] = await p.almacen.encolarLote(ops, blobs);
      await refrescar(true);
      return { novedad, adjuntos };
    },
    sincronizar,
    async enviarYEsperar(id) {
      esperando.add(id);
      try {
        if (!entorno.enLinea()) {
          cambiar({ online: false });
          return { tipo: "pendiente" };
        }
        await sincronizar();
        const d = desenlaces.get(id);
        if (!d) return { tipo: "pendiente" };
        if (d.tipo === "rechazado") await descartar(id);
        return d;
      } finally {
        esperando.delete(id);
        desenlaces.delete(id);
      }
    },
    descartar,
    reintentar,
    iniciar({ intervaloMs = 30_000 } = {}) {
      activo = true;
      const alOnline = () => {
        cambiar({ online: entorno.enLinea() });
        void sincronizar();
      };
      const alOffline = () => cambiar({ online: entorno.enLinea() });
      const alVisibilidad = () => {
        if (entorno.documento.visibilityState === "visible") alOnline();
      };
      entorno.ventana.addEventListener("online", alOnline);
      entorno.ventana.addEventListener("offline", alOffline);
      entorno.documento.addEventListener("visibilitychange", alVisibilidad);
      entorno.canal?.addEventListener("message", () => {
        if (activo) void refrescar(false);
      });
      const intervalo = entorno.setInterval(
        () => void sincronizar(),
        intervaloMs,
      );
      // Pasada temprana: iOS puede desalojar el storage de una PWA inactiva (R6.7).
      void refrescar(false).then(() => (activo ? sincronizar() : undefined));
      return () => {
        activo = false;
        entorno.ventana.removeEventListener("online", alOnline);
        entorno.ventana.removeEventListener("offline", alOffline);
        entorno.documento.removeEventListener(
          "visibilitychange",
          alVisibilidad,
        );
        entorno.clearInterval(intervalo);
        if (temporizadorReintento !== null) {
          entorno.clearTimeout(temporizadorReintento);
          temporizadorReintento = null;
        }
        entorno.canal?.close();
      };
    },
  };
}
