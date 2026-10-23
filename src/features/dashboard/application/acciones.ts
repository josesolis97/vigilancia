"use server";

import { crearClienteServidor } from "@/shared/supabase/servidor";

import { parseObjetivoId, type DatosPanel } from "../domain/panel";
import { obtenerPanel } from "./consultas";

/**
 * Vuelve a leer el panel para el contenedor en vivo. Corre con la sesion del usuario: la RLS y
 * es_gestion() de las vistas acotan todo a su empresa (un guardia o un anonimo no obtienen
 * datos); el filtro solo pasa si es un UUID.
 */
export async function cargarPanel(
  objetivoId: string | null,
): Promise<DatosPanel> {
  const supabase = await crearClienteServidor();
  return obtenerPanel(supabase, {
    objetivoId: parseObjetivoId(objetivoId ?? undefined),
  });
}
