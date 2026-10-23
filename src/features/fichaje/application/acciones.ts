"use server";

import { generarParaObjetivo } from "@/features/rondas/application/generacion-servidor";
import { crearClienteServidor } from "@/shared/supabase/servidor";

import { generarRondasTrasIngreso } from "./tras-fichaje";

/**
 * Tras confirmarse un ingreso (el fichaje ya viaja por la cola offline, directo a la RPC) se
 * generan las proximas rondas del objetivo. Best-effort. Solo si el usuario ve el objetivo.
 */
export async function generarRondasDelObjetivo(
  objetivoId: string,
): Promise<void> {
  const supabase = await crearClienteServidor();
  const { data } = await supabase
    .from("objetivo")
    .select("id")
    .eq("id", objetivoId)
    .maybeSingle();
  if (!data) return;
  await generarRondasTrasIngreso("ingreso", objetivoId, generarParaObjetivo);
}
