import { crearClienteServicio } from "@/shared/supabase/servicio";

import { crearPuertoEjecuciones } from "../infrastructure/ejecuciones-supabase";
import { generarEjecuciones } from "./generar-ejecuciones";

/** Horizonte del cron (cada 15 min): todo el proximo dia. */
export const HORIZONTE_CRON_HORAS = 24;
/** Horizonte on-demand tras el ingreso de un guardia: su turno. */
export const HORIZONTE_INGRESO_HORAS = 12;

/** Genera la agenda de todos los planes activos (lo invoca el cron). */
export function generarTodas() {
  return generarEjecuciones(crearPuertoEjecuciones(crearClienteServicio()), {
    ahora: new Date(),
    horizonteHoras: HORIZONTE_CRON_HORAS,
  });
}

/** Genera las proximas 12 h de un objetivo (tras el ingreso de un guardia). */
export function generarParaObjetivo(objetivoId: string) {
  return generarEjecuciones(crearPuertoEjecuciones(crearClienteServicio()), {
    ahora: new Date(),
    horizonteHoras: HORIZONTE_INGRESO_HORAS,
    objetivoId,
  });
}
