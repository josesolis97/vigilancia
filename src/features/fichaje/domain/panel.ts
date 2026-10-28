import {
  instanteDeLocal,
  sumarDias,
  validarRango,
} from "@/shared/tiempo/rango";

/**
 * Dominio del panel de fichajes (gestion): arma turnos (ingreso/egreso) a partir de los hechos
 * con sus correcciones, pagina, interpreta filtros y valida una correccion. Puro y sin IO. Ningun
 * tipo lleva coordenadas: solo distancia al objetivo y precision.
 */

export type TipoFichaje = "ingreso" | "egreso";

export type FilaFichaje = {
  id: string;
  guardiaId: string;
  guardia: string;
  objetivoId: string;
  objetivo: string;
  tipo: TipoFichaje;
  /** Cuando ocurrio (reloj del dispositivo, ISO). */
  instante: string;
  /** Cuando lo recibio el servidor (ISO). */
  servidorEn: string;
  precisionM: number;
  distanciaM: number | null;
  radioM: number | null;
  fueraDeZona: boolean;
  precisionBaja: boolean;
  /** Id del fichaje que este corrige, si es una correccion. */
  corrigeA: string | null;
  motivo: string | null;
  /** Nombre de quien lo registro (el guardia o el supervisor que corrigio). */
  registradoPor: string | null;
};

export type VersionFichaje = {
  id: string;
  tipo: TipoFichaje;
  instante: string;
  servidorEn: string;
  motivo: string | null;
  registradoPor: string | null;
  esOriginal: boolean;
};

export type EventoTurno = {
  /** Id de la version VIGENTE: es el que se corrige. */
  id: string;
  tipo: TipoFichaje;
  instante: string;
  precisionM: number;
  distanciaM: number | null;
  radioM: number | null;
  fueraDeZona: boolean;
  precisionBaja: boolean;
  corregido: boolean;
  /** Valor original (antes de la primera correccion) cuando hay correcciones. */
  original: { tipo: TipoFichaje; instante: string } | null;
  /** Cadena del original a la vigente. */
  versiones: VersionFichaje[];
};

export type EstadoTurno = "abierto" | "cerrado" | "sin_egreso" | "sin_ingreso";

export type TurnoPanel = {
  clave: string;
  guardiaId: string;
  guardia: string;
  objetivoId: string;
  objetivo: string;
  ingreso: EventoTurno | null;
  egreso: EventoTurno | null;
  duracionMin: number | null;
  estado: EstadoTurno;
  fueraDeZona: boolean;
  precisionBaja: boolean;
  corregido: boolean;
};

const ms = (iso: string) => new Date(iso).getTime();

function versionesDe(f: FilaFichaje, porId: Map<string, FilaFichaje>) {
  const cadena: FilaFichaje[] = [];
  const vistos = new Set<string>();
  for (
    let actual: FilaFichaje | undefined = f;
    actual && !vistos.has(actual.id);
    actual = actual.corrigeA ? porId.get(actual.corrigeA) : undefined
  ) {
    vistos.add(actual.id);
    cadena.unshift(actual);
  }
  return cadena.map<VersionFichaje>((v) => ({
    id: v.id,
    tipo: v.tipo,
    instante: v.instante,
    servidorEn: v.servidorEn,
    motivo: v.motivo,
    registradoPor: v.registradoPor,
    esOriginal: v.corrigeA === null,
  }));
}

function eventoDe(
  f: FilaFichaje,
  porId: Map<string, FilaFichaje>,
): EventoTurno {
  const versiones = versionesDe(f, porId);
  return {
    id: f.id,
    tipo: f.tipo,
    instante: f.instante,
    precisionM: f.precisionM,
    distanciaM: f.distanciaM,
    radioM: f.radioM,
    fueraDeZona: f.fueraDeZona,
    precisionBaja: f.precisionBaja,
    corregido: f.corrigeA !== null,
    original:
      versiones.length > 1
        ? { tipo: versiones[0].tipo, instante: versiones[0].instante }
        : null,
    versiones,
  };
}

/**
 * Arma los turnos de un conjunto de fichajes (con las cadenas de correccion completas).
 * `abiertos` son los ids VIGENTES de los ingresos que el servidor considera turno abierto
 * (vista turno_abierto): un ingreso sin egreso que no esta ahi quedo "sin egreso".
 */
export function armarTurnos(
  filas: FilaFichaje[],
  abiertos: ReadonlySet<string>,
): TurnoPanel[] {
  const porId = new Map(filas.map((f) => [f.id, f]));
  const reemplazados = new Set(
    filas.flatMap((f) => (f.corrigeA ? [f.corrigeA] : [])),
  );
  const vigentes = filas
    .filter((f) => !reemplazados.has(f.id))
    .sort(
      (a, b) =>
        ms(a.instante) - ms(b.instante) ||
        (a.tipo === b.tipo ? 0 : a.tipo === "ingreso" ? -1 : 1) ||
        a.id.localeCompare(b.id),
    );

  const turnos: TurnoPanel[] = [];
  const cerrar = (ing: FilaFichaje | null, egr: FilaFichaje | null) => {
    const base = (ing ?? egr)!;
    const ingreso = ing ? eventoDe(ing, porId) : null;
    const egreso = egr ? eventoDe(egr, porId) : null;
    const eventos = [ingreso, egreso].filter(
      (e): e is EventoTurno => e !== null,
    );
    turnos.push({
      clave: base.id,
      guardiaId: base.guardiaId,
      guardia: base.guardia,
      objetivoId: base.objetivoId,
      objetivo: base.objetivo,
      ingreso,
      egreso,
      duracionMin:
        ing && egr
          ? Math.round((ms(egr.instante) - ms(ing.instante)) / 60_000)
          : null,
      estado: !ing
        ? "sin_ingreso"
        : egr
          ? "cerrado"
          : abiertos.has(ing.id)
            ? "abierto"
            : "sin_egreso",
      fueraDeZona: eventos.some((e) => e.fueraDeZona),
      precisionBaja: eventos.some((e) => e.precisionBaja),
      corregido: eventos.some((e) => e.corregido),
    });
  };

  const porGuardia = new Map<string, FilaFichaje[]>();
  for (const f of vigentes) {
    porGuardia.set(f.guardiaId, [...(porGuardia.get(f.guardiaId) ?? []), f]);
  }
  for (const eventos of porGuardia.values()) {
    let abierto: FilaFichaje | null = null;
    for (const e of eventos) {
      if (e.tipo === "ingreso") {
        if (abierto) cerrar(abierto, null);
        abierto = e;
      } else {
        cerrar(abierto, e);
        abierto = null;
      }
    }
    if (abierto) cerrar(abierto, null);
  }

  const inicio = (t: TurnoPanel) => ms((t.ingreso ?? t.egreso)!.instante);
  return turnos.sort(
    (a, b) =>
      inicio(b) - inicio(a) ||
      a.guardia.localeCompare(b.guardia) ||
      a.clave.localeCompare(b.clave),
  );
}

export function duracionTexto(min: number | null): string {
  if (min === null) return "—";
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export const TAMANO_PAGINA = 20;

export function paginar<T>(items: T[], pagina: number, tamano = TAMANO_PAGINA) {
  const paginas = Math.max(1, Math.ceil(items.length / tamano));
  const actual = Math.min(Math.max(1, Math.trunc(pagina) || 1), paginas);
  return {
    items: items.slice((actual - 1) * tamano, actual * tamano),
    pagina: actual,
    paginas,
    total: items.length,
  };
}

// --- Filtros ----------------------------------------------------------------------------------

export type FiltrosFichajes = {
  objetivoId: string | null;
  guardiaId: string | null;
  desde: string;
  hasta: string;
  pagina: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const primero = (v: string | string[] | undefined) =>
  (Array.isArray(v) ? v[0] : v) ?? "";

/** Interpreta los parametros de la URL; lo invalido vuelve al valor por defecto. `hoy` es el dia local. */
export function parsearFiltros(
  params: Record<string, string | string[] | undefined>,
  hoy: string,
): { filtros: FiltrosFichajes; aviso: string | null } {
  const id = (clave: string) => {
    const v = primero(params[clave]);
    return UUID.test(v) ? v : null;
  };
  const desdeCrudo = primero(params.desde);
  const hastaCrudo = primero(params.hasta);
  const hasta = hastaCrudo || hoy;
  // Sin «desde», son 7 dias terminando en «hasta» (si «hasta» es valida; si no, en hoy).
  const base = validarRango(hasta, hasta).ok ? hasta : hoy;
  const desde = desdeCrudo || sumarDias(base, -6);

  let aviso: string | null = null;
  let rango = { desde, hasta };
  const r = validarRango(desde, hasta);
  if (!r.ok) {
    aviso = r.mensaje;
    rango = { desde: sumarDias(hoy, -6), hasta: hoy };
  }
  const pagina = /^[1-9]\d*$/.test(primero(params.pagina))
    ? Number(primero(params.pagina))
    : 1;
  return {
    filtros: {
      objetivoId: id("objetivo"),
      guardiaId: id("guardia"),
      ...rango,
      pagina,
    },
    aviso,
  };
}

// --- Correccion -------------------------------------------------------------------------------

export const MOTIVO_MIN = 3;
export const MOTIVO_MAX = 500;
const TOLERANCIA_RELOJ_MS = 5 * 60_000;

export type CrudoCorreccion = {
  tipo?: string;
  fecha?: string;
  hora?: string;
  motivo?: string;
};

export type CorreccionValida = {
  tipo: TipoFichaje;
  dispositivoEn: string;
  motivo: string;
};

export function validarCorreccion(
  crudo: CrudoCorreccion,
  ctx: {
    tz: string;
    ahora: Date;
    actual: { tipo: TipoFichaje; instante: string };
  },
):
  | { ok: true; valor: CorreccionValida }
  | { ok: false; errores: Record<string, string> } {
  const errores: Record<string, string> = {};
  const tipo =
    crudo.tipo === "ingreso" || crudo.tipo === "egreso" ? crudo.tipo : null;
  if (!tipo) errores.tipo = "Elegí ingreso o egreso.";

  const fecha = crudo.fecha ?? "";
  const hora = crudo.hora ?? "";
  const instante = instanteDeLocal(fecha, hora, ctx.tz);
  if (instanteDeLocal(fecha, "00:00", ctx.tz) === null) {
    errores.fecha = "Ingresá una fecha válida.";
  } else if (instante === null) {
    errores.hora = "Ingresá una hora válida (HH:mm).";
  } else if (ms(instante) > ctx.ahora.getTime() + TOLERANCIA_RELOJ_MS) {
    errores.fecha =
      "La fecha y hora no pueden ser posteriores a la hora actual.";
  }

  const motivo = (crudo.motivo ?? "").trim();
  if (motivo.length < MOTIVO_MIN || motivo.length > MOTIVO_MAX) {
    errores.motivo = `Contanos el motivo (entre ${MOTIVO_MIN} y ${MOTIVO_MAX} caracteres).`;
  }

  if (
    Object.keys(errores).length === 0 &&
    tipo === ctx.actual.tipo &&
    instante !== null &&
    Math.floor(ms(instante) / 60_000) ===
      Math.floor(ms(ctx.actual.instante) / 60_000)
  ) {
    errores.general = "No hay cambios para guardar: cambiá el tipo o la hora.";
  }

  if (Object.keys(errores).length > 0 || !tipo || instante === null) {
    return { ok: false, errores };
  }
  return { ok: true, valor: { tipo, dispositivoEn: instante, motivo } };
}
