import type { PlanAgenda } from "./agenda";

/** Columnas de plan_ronda que determinan la agenda. */
export type FilaPlan = {
  frecuencia: "cada_n_horas" | "horarios_fijos";
  cada_n_horas: number | null;
  hora_inicio: string | null;
  hora_fin: string | null;
  horarios: string[] | null;
  ventana_min: number;
  tolerancia_min: number;
};

export function aPlanAgenda(f: FilaPlan): PlanAgenda {
  const comunes = {
    ventanaMin: f.ventana_min,
    toleranciaMin: f.tolerancia_min,
  };
  return f.frecuencia === "horarios_fijos"
    ? { ...comunes, frecuencia: "horarios_fijos", horarios: f.horarios ?? [] }
    : {
        ...comunes,
        frecuencia: "cada_n_horas",
        cadaNHoras: f.cada_n_horas ?? 1,
        horaInicio: f.hora_inicio ?? "00:00",
        horaFin: f.hora_fin,
      };
}
