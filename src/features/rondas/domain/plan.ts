// Reglas de dominio del plan de rondas para el panel (validacion de formulario y presentacion).

export type ResultadoValidacion<T> =
  { ok: true; valor: T } | { ok: false; errores: Record<string, string> };

export type DatosPlan = {
  nombre: string;
  orden_obligatorio: boolean;
  frecuencia: "cada_n_horas" | "horarios_fijos";
  cada_n_horas: number | null;
  hora_inicio: string | null;
  hora_fin: string | null;
  horarios: string[] | null;
  ventana_min: number;
  tolerancia_min: number;
};

type Crudo = Record<string, string | undefined>;

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

function hora(v: string | undefined): string | null {
  const t = (v ?? "").trim();
  return HORA.test(t) ? t : null;
}

function entero(v: string | undefined): number | null {
  const t = (v ?? "").trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isInteger(n) ? n : Number.NaN;
}

function leerHorarios(texto: string | undefined): string[] | null {
  const partes = (texto ?? "").split(/[\s,;]+/).filter(Boolean);
  if (partes.length === 0 || partes.some((p) => !HORA.test(p))) return null;
  return [...new Set(partes)].sort();
}

export function validarPlan(d: Crudo): ResultadoValidacion<DatosPlan> {
  const errores: Record<string, string> = {};
  const nombre = (d.nombre ?? "").trim();
  if (!nombre) errores.nombre = "El nombre es obligatorio.";

  const ventana = entero(d.ventana_min);
  if (ventana === null || !(ventana > 0)) {
    errores.ventana_min = "La ventana debe ser un entero mayor a 0 (minutos).";
  }
  const tol = entero(d.tolerancia_min) ?? 0;
  if (!(tol >= 0)) {
    errores.tolerancia_min = "La tolerancia debe ser un entero de 0 o más.";
  }

  const comunes = {
    nombre,
    orden_obligatorio: d.orden_obligatorio === "on",
    ventana_min: ventana ?? 0,
    tolerancia_min: tol,
  };

  if (d.frecuencia === "horarios_fijos") {
    const horarios = leerHorarios(d.horarios);
    if (!horarios) {
      errores.horarios =
        "Ingresá al menos un horario válido (HH:MM), p. ej. 22:00, 02:00.";
    }
    if (Object.keys(errores).length > 0 || !horarios)
      return { ok: false, errores };
    return {
      ok: true,
      valor: {
        ...comunes,
        frecuencia: "horarios_fijos",
        cada_n_horas: null,
        hora_inicio: null,
        hora_fin: null,
        horarios,
      },
    };
  }

  if (d.frecuencia !== "cada_n_horas") {
    errores.frecuencia = "Elegí una frecuencia.";
    return { ok: false, errores };
  }
  const cada = entero(d.cada_n_horas);
  if (cada === null || !(cada >= 1 && cada <= 24)) {
    errores.cada_n_horas = "Debe ser un entero entre 1 y 24 horas.";
  }
  const inicio = hora(d.hora_inicio);
  if (!inicio) errores.hora_inicio = "Ingresá la hora de inicio (HH:MM).";
  const finTexto = (d.hora_fin ?? "").trim();
  const fin = finTexto === "" ? null : hora(finTexto);
  if (finTexto !== "" && !fin)
    errores.hora_fin = "Hora de fin inválida (HH:MM).";
  else if (fin && fin === inicio) {
    errores.hora_fin = "La hora de fin no puede ser igual a la de inicio.";
  }
  if (Object.keys(errores).length > 0 || cada === null || !inicio) {
    return { ok: false, errores };
  }
  return {
    ok: true,
    valor: {
      ...comunes,
      frecuencia: "cada_n_horas",
      cada_n_horas: cada,
      hora_inicio: inicio,
      hora_fin: fin,
      horarios: null,
    },
  };
}

type FrecuenciaDescribible = {
  frecuencia: "cada_n_horas" | "horarios_fijos";
  cada_n_horas: number | null;
  hora_inicio: string | null;
  hora_fin: string | null;
  horarios: string[] | null;
};

const hhmm = (t: string) => t.slice(0, 5);

export function describirFrecuencia(p: FrecuenciaDescribible): string {
  if (p.frecuencia === "horarios_fijos") {
    const h = [...(p.horarios ?? [])].map(hhmm).sort();
    if (h.length <= 1) return `A las ${h[0] ?? "—"}`;
    return `A las ${h.slice(0, -1).join(", ")} y ${h.at(-1)}`;
  }
  const inicio = hhmm(p.hora_inicio ?? "00:00");
  return p.hora_fin
    ? `Cada ${p.cada_n_horas} h, de ${inicio} a ${hhmm(p.hora_fin)}`
    : `Cada ${p.cada_n_horas} h desde las ${inicio}`;
}

/** Copia de la lista con el elemento desplazado `delta` lugares (no-op fuera de rango). */
export function moverElemento<T>(
  lista: T[],
  indice: number,
  delta: number,
): T[] {
  const destino = indice + delta;
  if (indice < 0 || indice >= lista.length) return lista;
  if (destino < 0 || destino >= lista.length) return lista;
  const copia = [...lista];
  [copia[indice], copia[destino]] = [copia[destino], copia[indice]];
  return copia;
}

export type EstadoRonda =
  "pendiente" | "en_curso" | "completa" | "incompleta" | "vencida";

export function etiquetaEstado(estado: EstadoRonda): {
  texto: string;
  tono: "ok" | "alerta" | "peligro" | "info" | "neutro";
} {
  switch (estado) {
    case "pendiente":
      return { texto: "Pendiente", tono: "info" };
    case "en_curso":
      return { texto: "En curso", tono: "info" };
    case "completa":
      return { texto: "Completa", tono: "ok" };
    case "incompleta":
      return { texto: "Incompleta", tono: "alerta" };
    case "vencida":
      return { texto: "Vencida", tono: "peligro" };
  }
}
