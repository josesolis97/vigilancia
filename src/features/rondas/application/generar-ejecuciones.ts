import { generarAgenda, type PlanAgenda } from "../domain/agenda";

export type PlanGenerable = {
  id: string;
  objetivoId: string;
  tz: string;
  plan: PlanAgenda;
};

export type PuertoEjecuciones = {
  /** Planes activos (opcionalmente de un solo objetivo). */
  planesActivos(objetivoId?: string): Promise<PlanGenerable[]>;
  /** Inserta de forma idempotente; devuelve cuantas ejecuciones eran nuevas. */
  insertar(planId: string, inicios: string[]): Promise<number>;
};

export type ResultadoGeneracion = {
  planes: number;
  creadas: number;
  errores: number;
};

/**
 * Genera las ejecuciones de [ahora, ahora + horizonte). No retrocede: lo ya
 * pasado no se crea. Idempotente porque la insercion ignora (plan, inicio) repetidos.
 */
export async function generarEjecuciones(
  puerto: PuertoEjecuciones,
  opciones: { ahora: Date; horizonteHoras: number; objetivoId?: string },
): Promise<ResultadoGeneracion> {
  const { ahora, horizonteHoras, objetivoId } = opciones;
  const hasta = new Date(ahora.getTime() + horizonteHoras * 3_600_000);
  const planes = await puerto.planesActivos(objetivoId);
  const resultado: ResultadoGeneracion = {
    planes: planes.length,
    creadas: 0,
    errores: 0,
  };
  for (const p of planes) {
    const inicios = generarAgenda(p.plan, ahora, hasta, p.tz).map(
      (e) => e.programadaInicio,
    );
    if (inicios.length === 0) continue;
    try {
      resultado.creadas += await puerto.insertar(p.id, inicios);
    } catch {
      // Un plan defectuoso no debe impedir generar los demas.
      resultado.errores += 1;
    }
  }
  return resultado;
}
