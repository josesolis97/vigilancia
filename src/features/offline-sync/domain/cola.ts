/**
 * Dominio puro de la cola offline (R6.x). Sin IO: el almacenamiento (IndexedDB), el
 * transporte (Supabase) y los locks viven en infrastructure/application.
 */

export type TipoItem = "fichaje" | "escaneo" | "novedad" | "adjunto";
export type EstadoItem = "pendiente" | "enviando" | "error";

export type PayloadFichaje = {
  objetivoId: string;
  tipo: "ingreso" | "egreso";
  lat: number;
  lng: number;
  precisionM: number;
};

export type PayloadEscaneo = {
  qrToken: string;
  /** Ronda elegida por el guardia; null = que el servidor la resuelva. */
  rondaEjecucionId: string | null;
  /** null solo con origen `sin_gps`. */
  lat: number | null;
  lng: number | null;
  precisionM: number | null;
  /** Ausente en items encolados por versiones viejas: `actual`. */
  origenUbicacion?: "actual" | "previa" | "sin_gps";
  ubicacionEn?: string | null;
};

export type PayloadNovedad = {
  objetivoId: string;
  tipoId: string;
  texto: string;
  /** Cantidad de fotos que se subiran (cada una es un item `adjunto` aparte). */
  adjuntosDeclarados: number;
  lat: number | null;
  lng: number | null;
  precisionM: number | null;
};

export type PayloadAdjunto = {
  novedadId: string;
  empresaId: string;
};

type Base = {
  /** UUID v4 del cliente: clave de idempotencia en el servidor (R6.4). */
  id: string;
  /**
   * Usuario (`sub` de la sesion) que encolo la operacion. El almacen lo estampa y solo
   * muestra/envia los items de la sesion actual: en un dispositivo compartido nadie ve ni
   * envia lo de otro.
   */
  duenoId: string;
  /** Hora del reloj del dispositivo al capturar la operacion. */
  dispositivoEn: string;
  /** Orden de captura, monotono creciente: define el FIFO (R6.3). */
  creadoSeq: number;
  estado: EstadoItem;
  intentos: number;
  /** Epoch ms a partir del cual se puede reintentar; null = ya. */
  proximoIntento: number | null;
  errorMotivo: string | null;
};

export type ItemCola = Base &
  (
    | { tipo: "fichaje"; payload: PayloadFichaje }
    | { tipo: "escaneo"; payload: PayloadEscaneo }
    | { tipo: "novedad"; payload: PayloadNovedad }
    | { tipo: "adjunto"; payload: PayloadAdjunto }
  );

// ---------------------------------------------------------------------------
// Backoff y clasificacion de errores (R6.3, R6.5)
// ---------------------------------------------------------------------------

export const BACKOFF_BASE_MS = 2_000;
export const BACKOFF_MAX_MS = 5 * 60_000;

/** Espera antes del intento numero `intentos + 1`: exponencial, con tope de 5 min. */
export function backoffMs(intentos: number): number {
  if (intentos <= 0) return 0;
  // Con 2^30 ya se supera el tope por mucho: evita desbordes con intentos enormes.
  const exponente = Math.min(intentos - 1, 30);
  return Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** exponente);
}

export type RespuestaFallida = {
  /** Codigo HTTP; 0/null/undefined = no hubo respuesta (red). */
  status?: number | null;
  /** Fallo de transporte (fetch rechazado, timeout). */
  red?: boolean;
  /** Codigo de error de Postgres/PostgREST si lo hay. */
  codigo?: string | null;
};

export type ClaseFalla = "permanente" | "reintentable";

/** Estados 4xx que NO son culpa del dato: sesion vencida, timeout, limite de tasa. */
const REINTENTABLES_4XX = new Set([401, 408, 425, 429]);
/** Serialization failure / deadlock: el mismo UUID se puede reenviar sin riesgo. */
const CODIGOS_TRANSITORIOS = new Set(["40001", "40P01"]);

/**
 * 4xx de validacion/autorizacion = permanente (el dato no va a mejorar reenviandolo).
 * Red, 5xx y los 4xx transitorios = reintentable con backoff.
 */
export function clasificarRespuesta(r: RespuestaFallida): ClaseFalla {
  if (r.red) return "reintentable";
  if (r.codigo && CODIGOS_TRANSITORIOS.has(r.codigo)) return "reintentable";
  const status = r.status ?? 0;
  if (status === 0) return "reintentable";
  if (status >= 500) return "reintentable";
  if (REINTENTABLES_4XX.has(status)) return "reintentable";
  if (status >= 400) return "permanente";
  return "reintentable";
}

// ---------------------------------------------------------------------------
// Orden de procesamiento
// ---------------------------------------------------------------------------

export type Accion =
  | { accion: "nada" }
  | { accion: "enviar"; item: ItemCola }
  | { accion: "esperar"; hasta: number | null };

const porSeq = (a: ItemCola, b: ItemCola) => a.creadoSeq - b.creadoSeq;

/**
 * FIFO por creadoSeq. Los items en `error` se saltean (no bloquean al resto, R6.5). Un item
 * pendiente de reintento SI bloquea a los posteriores: un escaneo no puede adelantarse al
 * ingreso que lo habilita.
 */
export function siguienteAccion(items: ItemCola[], ahora: number): Accion {
  const vivos = items.filter((i) => i.estado !== "error").sort(porSeq);
  const primero = vivos[0];
  if (!primero) return { accion: "nada" };
  // Otra pestana lo esta enviando: no se duplica ni se adelanta el siguiente.
  if (primero.estado === "enviando") return { accion: "esperar", hasta: null };
  if (primero.proximoIntento !== null && primero.proximoIntento > ahora) {
    return { accion: "esperar", hasta: primero.proximoIntento };
  }
  return { accion: "enviar", item: primero };
}

/** Resultado de una falla: permanente -> error visible; reintentable -> backoff. */
export function aplicarFalla(
  item: ItemCola,
  clase: ClaseFalla,
  motivo: string,
  ahora: number,
): ItemCola {
  const intentos = item.intentos + 1;
  if (clase === "permanente") {
    return {
      ...item,
      estado: "error",
      intentos,
      proximoIntento: null,
      errorMotivo: motivo,
    };
  }
  return {
    ...item,
    estado: "pendiente",
    intentos,
    proximoIntento: ahora + backoffMs(intentos),
    errorMotivo: motivo,
  };
}

// ---------------------------------------------------------------------------
// Resumen para la UI (R6.6)
// ---------------------------------------------------------------------------

export type ResumenCola = {
  pendientes: number;
  errores: number;
  total: number;
  proximoIntento: number | null;
};

export function resumenCola(items: ItemCola[]): ResumenCola {
  let pendientes = 0;
  let errores = 0;
  let proximoIntento: number | null = null;
  for (const i of items) {
    if (i.estado === "error") {
      errores += 1;
      continue;
    }
    pendientes += 1;
    if (
      i.proximoIntento !== null &&
      (proximoIntento === null || i.proximoIntento < proximoIntento)
    ) {
      proximoIntento = i.proximoIntento;
    }
  }
  return { pendientes, errores, total: items.length, proximoIntento };
}

// ---------------------------------------------------------------------------
// Turno local y gate de GPS (R3.5)
// ---------------------------------------------------------------------------

export type TurnoLocal = { objetivoId: string; desde: string };

function fichajesVivos(items: ItemCola[]) {
  return items
    .filter(
      (i): i is Extract<ItemCola, { tipo: "fichaje" }> =>
        i.tipo === "fichaje" && i.estado !== "error",
    )
    .sort(porSeq);
}

/**
 * Turno que el dispositivo cree tener: el ultimo turno conocido del servidor mas los
 * fichajes que todavia estan en cola, aplicados en orden de captura.
 */
export function turnoLocal(
  base: TurnoLocal | null,
  items: ItemCola[],
): TurnoLocal | null {
  let turno = base;
  for (const f of fichajesVivos(items)) {
    turno =
      f.payload.tipo === "ingreso"
        ? { objetivoId: f.payload.objetivoId, desde: f.dispositivoEn }
        : null;
  }
  return turno;
}

/**
 * Un egreso encolado (aunque el servidor aun no lo vio) ya terminó el turno: no se
 * capturan mas posiciones (Ley 25.326, R3.5). Un egreso rechazado deja de bloquear.
 */
export function bloqueaGps(items: ItemCola[]): boolean {
  const ultimo = fichajesVivos(items).at(-1);
  return ultimo?.payload.tipo === "egreso";
}
