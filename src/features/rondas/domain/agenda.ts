// Agenda de rondas: calcula los inicios programados de un plan. Funcion pura,
// sin IO. Los horarios del plan son "hora de pared" en la zona del tenant.

export type PlanAgenda = {
  ventanaMin: number;
  toleranciaMin: number;
} & (
  | {
      frecuencia: "cada_n_horas";
      cadaNHoras: number;
      /** "HH:mm" o "HH:mm:ss". */
      horaInicio: string;
      /** Fin de la ventana activa diaria (puede cruzar medianoche). null = 24 h. */
      horaFin?: string | null;
    }
  | { frecuencia: "horarios_fijos"; horarios: string[] }
);

export type EjecucionAgenda = {
  /** ISO UTC. Clave de idempotencia junto con el plan. */
  programadaInicio: string;
  /** inicio + ventana + tolerancia (ISO UTC). */
  ventanaFin: string;
};

const MIN_POR_DIA = 1440;

function aMinutos(hora: string): number {
  const [h, m] = hora.split(":").map(Number);
  return h * 60 + m;
}

type Fecha = { anio: number; mes: number; dia: number };

function partesEn(ms: number, tz: string) {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  })
    .formatToParts(new Date(ms))
    .reduce<Record<string, number>>((acc, x) => {
      if (x.type !== "literal") acc[x.type] = Number(x.value);
      return acc;
    }, {});
  return p;
}

function fechaLocal(ms: number, tz: string): Fecha {
  const p = partesEn(ms, tz);
  return { anio: p.year, mes: p.month, dia: p.day };
}

/** Desfasaje (ms) de la zona respecto de UTC en el instante dado. */
function desfasaje(ms: number, tz: string): number {
  const p = partesEn(ms, tz);
  const comoUtc = Date.UTC(
    p.year,
    p.month - 1,
    p.day,
    p.hour,
    p.minute,
    p.second,
  );
  return comoUtc - Math.floor(ms / 1000) * 1000;
}

/** Instante UTC (ms) de "dia local + minutos desde 00:00 local" en la zona. */
function instanteLocal(f: Fecha, minutos: number, tz: string): number {
  const pared = Date.UTC(f.anio, f.mes - 1, f.dia, 0, minutos);
  const primero = pared - desfasaje(pared, tz);
  // Reintento: si cruzamos un cambio de DST el desfasaje difiere.
  return pared - desfasaje(primero, tz);
}

function desplazarDias(f: Fecha, dias: number): Fecha {
  const d = new Date(Date.UTC(f.anio, f.mes - 1, f.dia + dias));
  return {
    anio: d.getUTCFullYear(),
    mes: d.getUTCMonth() + 1,
    dia: d.getUTCDate(),
  };
}

/** Minutos desde 00:00 local (del dia de la serie) de cada ocurrencia del plan. */
function minutosDelDia(plan: PlanAgenda): number[] {
  if (plan.frecuencia === "horarios_fijos") {
    return [...new Set(plan.horarios.map(aMinutos))].sort((a, b) => a - b);
  }
  const inicio = aMinutos(plan.horaInicio);
  const paso = plan.cadaNHoras * 60;
  const duracion = plan.horaFin
    ? (aMinutos(plan.horaFin) - inicio + MIN_POR_DIA) % MIN_POR_DIA
    : MIN_POR_DIA - 1;
  const minutos: number[] = [];
  for (let k = 0; k * paso <= duracion; k++) minutos.push(inicio + k * paso);
  return minutos;
}

/** [00:00, 24:00) del dia local de "ahora" en la zona dada (para listar "las de hoy"). */
export function rangoDiaLocal(
  ahora: Date,
  tz: string,
): { desde: Date; hasta: Date } {
  const dia = fechaLocal(ahora.getTime(), tz);
  return {
    desde: new Date(instanteLocal(dia, 0, tz)),
    hasta: new Date(instanteLocal(desplazarDias(dia, 1), 0, tz)),
  };
}

/**
 * Ejecuciones con inicio en [desde, hasta), ordenadas. Pura e idempotente:
 * rangos contiguos concatenados equivalen al rango completo.
 */
export function generarAgenda(
  plan: PlanAgenda,
  desde: Date,
  hasta: Date,
  tz: string,
): EjecucionAgenda[] {
  if (hasta.getTime() <= desde.getTime()) return [];
  const minutos = minutosDelDia(plan);
  const margenMs = (plan.ventanaMin + plan.toleranciaMin) * 60_000;
  const primerDia = desplazarDias(fechaLocal(desde.getTime(), tz), -1);
  const ultimoDia = fechaLocal(hasta.getTime(), tz);

  const inicios = new Set<number>();
  for (
    let f = primerDia;
    Date.UTC(f.anio, f.mes - 1, f.dia) <=
    Date.UTC(ultimoDia.anio, ultimoDia.mes - 1, ultimoDia.dia);
    f = desplazarDias(f, 1)
  ) {
    for (const m of minutos) {
      const ms = instanteLocal(f, m, tz);
      if (ms >= desde.getTime() && ms < hasta.getTime()) inicios.add(ms);
    }
  }
  return [...inicios]
    .sort((a, b) => a - b)
    .map((ms) => ({
      programadaInicio: new Date(ms).toISOString(),
      ventanaFin: new Date(ms + margenMs).toISOString(),
    }));
}
