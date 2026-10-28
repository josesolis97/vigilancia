import { TZ_POR_DEFECTO } from "./formato";

/**
 * Rangos de fechas por DIA LOCAL de la empresa (R8.1, R8.3). Las fechas viajan como
 * "YYYY-MM-DD" (dia calendario, sin hora ni zona); recien aca se convierten a un intervalo
 * UTC semiabierto [inicio, fin) usando la zona de la empresa, asi un evento a las 23:30 AR
 * (02:30 UTC del dia siguiente) cae en el dia local correcto.
 */

export const MAX_DIAS_RANGO = 31;

export type ErrorRango =
  | "formato_invalido"
  | "fecha_invalida"
  | "desde_posterior_a_hasta"
  | "rango_excede_maximo";

export type ResultadoRango =
  | { ok: true; dias: number }
  | { ok: false; error: ErrorRango; mensaje: string };

const FORMATO = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_DIA = 86_400_000;

/** Milisegundos UTC de la fecha a medianoche UTC, o null si no existe en el calendario. */
function fechaUtcMs(fecha: string): number | null {
  const m = FORMATO.exec(fecha);
  if (!m) return null;
  const [y, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const ms = Date.UTC(y, mes - 1, d);
  // Si el calendario "desborda" (30 de febrero, mes 13), la fecha reconstruida difiere.
  return aFecha(ms) === fecha ? ms : null;
}

const aFecha = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Suma (o resta) dias de calendario a un "YYYY-MM-DD" valido. */
export function sumarDias(fecha: string, dias: number): string {
  const ms = fechaUtcMs(fecha);
  if (ms === null) throw new Error(`fecha invalida: ${fecha}`);
  return aFecha(ms + dias * MS_DIA);
}

/** desde <= hasta (ambos inclusive) y a lo sumo `maxDias` dias. */
export function validarRango(
  desde: string,
  hasta: string,
  maxDias = MAX_DIAS_RANGO,
): ResultadoRango {
  if (!FORMATO.test(desde) || !FORMATO.test(hasta)) {
    return {
      ok: false,
      error: "formato_invalido",
      mensaje: "Las fechas deben tener el formato AAAA-MM-DD.",
    };
  }
  const d = fechaUtcMs(desde);
  const h = fechaUtcMs(hasta);
  if (d === null || h === null) {
    return {
      ok: false,
      error: "fecha_invalida",
      mensaje: "Alguna de las fechas no existe en el calendario.",
    };
  }
  if (d > h) {
    return {
      ok: false,
      error: "desde_posterior_a_hasta",
      mensaje: "La fecha «desde» no puede ser posterior a «hasta».",
    };
  }
  const dias = (h - d) / MS_DIA + 1; // medianoches UTC: division exacta
  if (dias > maxDias) {
    return {
      ok: false,
      error: "rango_excede_maximo",
      mensaje: `El rango no puede superar los ${maxDias} días (pediste ${dias}).`,
    };
  }
  return { ok: true, dias };
}

const partesDe = (ms: number, tz: string) => {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(ms));
  const n = (tipo: string) =>
    Number(partes.find((p) => p.type === tipo)!.value);
  return {
    anio: n("year"),
    mes: n("month"),
    dia: n("day"),
    hora: n("hour"),
    minuto: n("minute"),
    segundo: n("second"),
  };
};

/** Desfasaje de la zona respecto de UTC (local - UTC) en ese instante, en ms. */
function desfasajeMs(ms: number, tz: string): number {
  const p = partesDe(ms, tz);
  const comoUtc = Date.UTC(
    p.anio,
    p.mes - 1,
    p.dia,
    p.hora,
    p.minuto,
    p.segundo,
  );
  return comoUtc - Math.floor(ms / 1000) * 1000;
}

/** Instante UTC (ms) de la medianoche local de la fecha en la zona (tolera horario de verano). */
function medianocheLocalMs(fecha: string, tz: string): number {
  const base = fechaUtcMs(fecha);
  if (base === null) throw new Error(`fecha invalida: ${fecha}`);
  const aproximado = base - desfasajeMs(base, tz);
  return base - desfasajeMs(aproximado, tz);
}

/** Dia calendario ("YYYY-MM-DD") que corresponde a un instante en la zona. */
export function diaLocal(iso: string, tz = TZ_POR_DEFECTO): string {
  const p = partesDe(new Date(iso).getTime(), tz);
  const dos = (v: number) => String(v).padStart(2, "0");
  return `${p.anio}-${dos(p.mes)}-${dos(p.dia)}`;
}

/**
 * Intervalo UTC semiabierto [inicio, fin) que cubre desde 00:00 del dia `desde` hasta las
 * 24:00 del dia `hasta`, ambos en la zona indicada.
 */
export function limitesUtc(
  desde: string,
  hasta: string,
  tz = TZ_POR_DEFECTO,
): { inicio: string; fin: string } {
  return {
    inicio: new Date(medianocheLocalMs(desde, tz)).toISOString(),
    fin: new Date(medianocheLocalMs(sumarDias(hasta, 1), tz)).toISOString(),
  };
}

const HORA = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Instante UTC (ISO) de una fecha "AAAA-MM-DD" y una hora "HH:mm" locales de la zona, o null si
 * alguna no es valida. Mismo refinamiento en dos pasos que la medianoche local (horario de verano).
 */
export function instanteDeLocal(
  fecha: string,
  hora: string,
  tz = TZ_POR_DEFECTO,
): string | null {
  const base = fechaUtcMs(fecha);
  const h = HORA.exec(hora);
  if (base === null || !h) return null;
  const local = base + (Number(h[1]) * 60 + Number(h[2])) * 60_000;
  const aproximado = local - desfasajeMs(local, tz);
  return new Date(local - desfasajeMs(aproximado, tz)).toISOString();
}

/** Fecha "AAAA-MM-DD" y hora "HH:mm" locales de la zona para un instante. */
export function fechaHoraLocal(
  iso: string,
  tz = TZ_POR_DEFECTO,
): { fecha: string; hora: string } {
  const p = partesDe(new Date(iso).getTime(), tz);
  const dos = (v: number) => String(v).padStart(2, "0");
  return {
    fecha: `${p.anio}-${dos(p.mes)}-${dos(p.dia)}`,
    hora: `${dos(p.hora)}:${dos(p.minuto)}`,
  };
}
