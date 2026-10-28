export type TipoFichaje = "ingreso" | "egreso";

export type Fichaje = {
  id: string;
  tipo: TipoFichaje;
  objetivoId: string;
  /** ISO 8601; el orden del turno lo define el servidor. */
  servidorEn: string;
  corrigeA?: string;
};

export type Turno = { ingresoId: string; objetivoId: string; desde: string };

export type MotivoRechazo =
  "turno_ya_abierto" | "sin_turno_abierto" | "objetivo_distinto";

export type ResultadoFichaje =
  { ok: true } | { ok: false; motivo: MotivoRechazo };

/** El turno esta abierto si el ultimo fichaje (por servidorEn) es un ingreso. */
export function turnoAbierto(fichajes: Fichaje[]): Turno | null {
  const ultimo = [...fichajes]
    .sort((a, b) => Date.parse(a.servidorEn) - Date.parse(b.servidorEn))
    .at(-1);
  if (!ultimo || ultimo.tipo !== "ingreso") return null;
  return {
    ingresoId: ultimo.id,
    objetivoId: ultimo.objetivoId,
    desde: ultimo.servidorEn,
  };
}

/** Regla R3.2: a lo sumo un turno abierto; el egreso exige turno en ese objetivo. */
export function validarFichaje(
  fichajes: Fichaje[],
  tipo: TipoFichaje,
  objetivoId: string,
): ResultadoFichaje {
  const turno = turnoAbierto(fichajes);
  if (tipo === "ingreso") {
    return turno ? { ok: false, motivo: "turno_ya_abierto" } : { ok: true };
  }
  if (!turno) return { ok: false, motivo: "sin_turno_abierto" };
  if (turno.objetivoId !== objetivoId) {
    return { ok: false, motivo: "objetivo_distinto" };
  }
  return { ok: true };
}
