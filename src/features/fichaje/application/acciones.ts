"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";

import { generarParaObjetivo } from "@/features/rondas/application/generacion-servidor";
import { crearClienteServidor } from "@/shared/supabase/servidor";

import {
  motivoDeError,
  type DatosFichaje,
  type ResultadoEnvio,
} from "./fichar";
import { generarRondasTrasIngreso } from "./tras-fichaje";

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
  // Best-effort y despues de la regla de dominio: no puede alterar el resultado del fichaje.
  after(() =>
    generarRondasTrasIngreso(datos.tipo, datos.objetivoId, generarParaObjetivo),
  );
  revalidatePath("/guardia");
  return { ok: true };
}
