"use server";

import { revalidatePath } from "next/cache";

import { crearClienteServidor } from "@/shared/supabase/servidor";

import {
  motivoDeErrorEscaneo,
  resultadoDeFila,
  type DatosEscaneo,
  type FilaEscaneo,
  type ResultadoEscaneo,
} from "./escanear";

// La validacion real (token, turno, radio, ventana, orden) la hace la RPC en el servidor.
export async function registrarEscaneo(
  datos: DatosEscaneo,
): Promise<ResultadoEscaneo> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("registrar_escaneo", {
    p_id: datos.id,
    p_qr_token: datos.qrToken,
    p_ronda_ejecucion_id: datos.rondaEjecucionId,
    p_lat: datos.lat,
    p_lng: datos.lng,
    p_precision_m: datos.precisionM,
    p_dispositivo_en: datos.dispositivoEn,
  });
  if (error || !data) {
    return { ok: false, motivo: motivoDeErrorEscaneo(error?.message ?? "") };
  }
  const fila = data as FilaEscaneo;
  let punto: { nombre: string; radioM: number } | null = null;
  if (fila.punto_control_id) {
    const { data: p } = await supabase
      .from("punto_control")
      .select("nombre, radio_m")
      .eq("id", fila.punto_control_id)
      .maybeSingle();
    if (p) punto = { nombre: p.nombre, radioM: p.radio_m };
  }
  revalidatePath("/guardia");
  return resultadoDeFila(fila, punto);
}
