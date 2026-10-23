import { obtenerContextoFichaje } from "@/features/fichaje/application/consultas";
import { tiposDeNovedad } from "@/features/novedades/application/consultas";
import { rondasDeObjetivo } from "@/features/rondas/application/consultas-guardia";
import { crearClienteServidor } from "@/shared/supabase/servidor";

import type { InicioOffline, RondasDeObjetivo } from "./cache-offline";

/**
 * Todo lo que el guardia necesita para trabajar el turno aunque se quede sin senal:
 * objetivos, turno, rondas de hoy de CADA objetivo asignado (el ingreso puede fichar sin red),
 * tipos de novedad y puntos con su token. Lo consume la pantalla de inicio y lo cachea.
 */
export async function datosInicioGuardia(ahora: Date): Promise<InicioOffline> {
  const supabase = await crearClienteServidor();
  const { objetivos, turno, precisionMaxM } = await obtenerContextoFichaje();
  const [tipos, puntos, rondas] = await Promise.all([
    tiposDeNovedad(),
    supabase
      .from("punto_control")
      .select("id, nombre, qr_token, objetivo_id, radio_m")
      .eq("activo", true),
    Promise.all(
      objetivos.map(
        async (o) =>
          [o.id, await rondasDeObjetivo(supabase, o.id, ahora)] as const,
      ),
    ),
  ]);
  return {
    generadoEn: ahora.toISOString(),
    objetivos,
    turno,
    precisionMaxM,
    rondasPorObjetivo: Object.fromEntries(rondas) as Record<
      string,
      RondasDeObjetivo
    >,
    tiposNovedad: tipos,
    puntos: (puntos.data ?? []).map((p) => ({
      id: p.id as string,
      nombre: p.nombre as string,
      qrToken: p.qr_token as string,
      objetivoId: p.objetivo_id as string,
      radioM: p.radio_m as number,
    })),
  };
}
