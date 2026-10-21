"use server";

import { revalidatePath } from "next/cache";

import { crearClienteServidor } from "@/shared/supabase/servidor";

import {
  motivoDeError,
  type DatosFichaje,
  type ResultadoEnvio,
} from "./fichar";

// La validacion real (turno, asignacion, flags) la hace la RPC en el servidor.
export async function registrarFichaje(
  datos: DatosFichaje,
): Promise<ResultadoEnvio> {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("registrar_fichaje", {
    p_id: datos.id,
    p_objetivo_id: datos.objetivoId,
    p_tipo: datos.tipo,
    p_lat: datos.lat,
    p_lng: datos.lng,
    p_precision_m: datos.precisionM,
    p_dispositivo_en: datos.dispositivoEn,
  });
  if (error) return { ok: false, motivo: motivoDeError(error.message) };
  revalidatePath("/guardia");
  return { ok: true };
}
