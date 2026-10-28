import type { EstadoRonda } from "./reporte";

export const ETIQUETA_ESTADO: Record<EstadoRonda, string> = {
  pendiente: "Pendiente",
  en_curso: "En curso",
  completa: "Completa",
  incompleta: "Incompleta",
  vencida: "Vencida",
};

/** "8 h 30 min", "45 min", "8 h": duracion legible de un turno. */
export function formatearDuracion(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h} h`;
  return `${h} h ${String(m).padStart(2, "0")} min`;
}

const PORCENTAJE = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });

export function formatearPorcentaje(pct: number | null): string {
  return pct === null ? "Sin rondas cerradas" : `${PORCENTAJE.format(pct)} %`;
}

/** "2 fotos (1 pendiente de subir)": las fotos subidas y las declaradas que aun faltan. */
export function resumenFotos(fotos: number, pendientes: number): string {
  const base =
    fotos === 0 ? "Sin fotos" : `${fotos} ${fotos === 1 ? "foto" : "fotos"}`;
  if (pendientes === 0) return base;
  return `${base} (${pendientes} ${pendientes === 1 ? "pendiente" : "pendientes"} de subir)`;
}
