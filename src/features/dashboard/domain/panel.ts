import type { Gravedad } from "@/features/novedades/domain/tipo-novedad";
import { etiquetaMotivo } from "@/features/rondas/domain/motivos";
import type { MotivoInvalido } from "@/features/rondas/domain/validar-escaneo";

/**
 * Dominio del dashboard del supervisor (R7.x). Solo hechos de fichaje, escaneo y novedad:
 * nunca posiciones continuas (R7.4), por eso ningun tipo lleva coordenadas.
 */

export type EstadoRondaPanel =
  "pendiente" | "en_curso" | "completa" | "incompleta" | "vencida";

export type FiltroPanel = { objetivoId?: string | null };

export type GuardiaEnTurno = {
  guardiaId: string;
  guardia: string;
  objetivoId: string;
  objetivo: string;
  desde: string;
  fueraDeZona: boolean;
  precisionBaja: boolean;
};

export type RondaHoy = {
  id: string;
  objetivoId: string;
  objetivo: string;
  plan: string;
  programadaInicio: string;
  ventanaFin: string;
  /** Estado guardado (lo cierra el cron cada 5 min). */
  estado: EstadoRondaPanel;
  /** Estado al instante de la consulta: una ronda con la ventana cerrada ya no esta pendiente. */
  estadoEfectivo: EstadoRondaPanel;
  puntosTotal: number;
  puntosOk: number;
  sincronizadaTarde: boolean;
};

export type NovedadReciente = {
  id: string;
  objetivoId: string;
  objetivo: string;
  guardia: string;
  tipo: string;
  gravedad: Gravedad;
  texto: string;
  servidorEn: string;
  corregida: boolean;
};

export type EscaneoInvalido = {
  id: string;
  /** null = token desconocido: no se sabe a que objetivo apuntaba. */
  objetivoId: string | null;
  objetivo: string | null;
  guardia: string;
  punto: string | null;
  motivos: string[];
  distanciaM: number | null;
  relojSospechoso: boolean;
  servidorEn: string;
};

export type DatosPanel = {
  enTurno: GuardiaEnTurno[];
  rondas: RondaHoy[];
  novedades: NovedadReciente[];
  escaneosInvalidos: EscaneoInvalido[];
};

export const PANEL_VACIO: DatosPanel = {
  enTurno: [],
  rondas: [],
  novedades: [],
  escaneosInvalidos: [],
};

export type ConteoRondas = Record<EstadoRondaPanel, number>;

/** Rondas del dia por estado efectivo (las tarjetas del panel). */
export function contarRondas(rondas: readonly RondaHoy[]): ConteoRondas {
  const conteo: ConteoRondas = {
    pendiente: 0,
    en_curso: 0,
    completa: 0,
    incompleta: 0,
    vencida: 0,
  };
  for (const r of rondas) conteo[r.estadoEfectivo] += 1;
  return conteo;
}

export const esCritica = (g: Gravedad) => g === "critica";

export function contarCriticas(novedades: readonly NovedadReciente[]): number {
  return novedades.filter((n) => esCritica(n.gravedad)).length;
}

/** Hay algo que mostrar en alguna seccion (para el estado vacio general). */
export function panelVacio(d: DatosPanel): boolean {
  return (
    d.enTurno.length === 0 &&
    d.rondas.length === 0 &&
    d.novedades.length === 0 &&
    d.escaneosInvalidos.length === 0
  );
}

/** Texto "2 de 3 puntos" del avance de una ronda. */
export function progresoRonda(r: Pick<RondaHoy, "puntosOk" | "puntosTotal">) {
  return `${r.puntosOk} de ${r.puntosTotal}`;
}

const PRIORIDAD_RONDA: Record<EstadoRondaPanel, number> = {
  vencida: 0,
  incompleta: 1,
  en_curso: 2,
  pendiente: 3,
  completa: 4,
};

/** Lo que requiere accion (vencidas, incompletas) primero; luego por hora de inicio. */
export function ordenarRondasPorAtencion(
  rondas: readonly RondaHoy[],
): RondaHoy[] {
  return [...rondas].sort(
    (a, b) =>
      PRIORIDAD_RONDA[a.estadoEfectivo] - PRIORIDAD_RONDA[b.estadoEfectivo] ||
      a.programadaInicio.localeCompare(b.programadaInicio),
  );
}

/** Conteo de una lista acotada: al llegar al tope se marca "15+" (puede haber mas). */
export function conteoConTope(cantidad: number, tope: number): string {
  return cantidad >= tope ? `${tope}+` : String(cantidad);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Filtro por objetivo tal como llega en la URL (?objetivo=<uuid>): solo un UUID pasa a la
 * consulta; vacio, "todos" o cualquier otra cosa = sin filtro.
 */
export function parseObjetivoId(
  valor: string | string[] | undefined,
): string | null {
  const v = Array.isArray(valor) ? valor[0] : valor;
  return v !== undefined && UUID.test(v) ? v : null;
}

/** Motivo de un escaneo invalido para el panel; uno desconocido se muestra tal cual. */
export function textoMotivoPanel(motivo: string): string {
  return etiquetaMotivo(motivo as MotivoInvalido) ?? motivo;
}
