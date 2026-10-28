import type { SupabaseClient } from "@supabase/supabase-js";

import type { PuertoEjecuciones } from "../application/generar-ejecuciones";
import { aPlanAgenda, type FilaPlan } from "../domain/plan-agenda";

type FilaPlanConId = FilaPlan & {
  id: string;
  objetivo_id: string;
  empresa: { tz: string } | null;
};

/** Puerto sobre Supabase. Requiere un cliente service_role (insertar_ejecuciones lo exige). */
export function crearPuertoEjecuciones(
  cliente: SupabaseClient,
): PuertoEjecuciones {
  return {
    async planesActivos(objetivoId) {
      let consulta = cliente
        .from("plan_ronda")
        .select(
          "id, objetivo_id, frecuencia, cada_n_horas, hora_inicio, hora_fin, horarios, ventana_min, tolerancia_min, empresa!inner(tz)",
        )
        .eq("activo", true)
        // Empresa suspendida: no se le generan rondas.
        .eq("empresa.activa", true);
      if (objetivoId) consulta = consulta.eq("objetivo_id", objetivoId);
      const { data, error } = await consulta.returns<FilaPlanConId[]>();
      if (error) throw new Error(error.message);
      return data.map((f) => ({
        id: f.id,
        objetivoId: f.objetivo_id,
        tz: f.empresa?.tz ?? "America/Argentina/Buenos_Aires",
        plan: aPlanAgenda(f),
      }));
    },
    async insertar(planId, inicios) {
      const { data, error } = await cliente.rpc("insertar_ejecuciones", {
        p_plan_id: planId,
        p_inicios: inicios,
      });
      if (error) throw new Error(error.message);
      return data as number;
    },
  };
}
