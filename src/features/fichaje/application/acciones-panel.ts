"use server";

import { revalidatePath } from "next/cache";

import { crearClienteServidor } from "@/shared/supabase/servidor";

import { corregirFichaje, type ResultadoCorreccion } from "./corregir";

const texto = (datos: FormData, campo: string) => {
  const v = datos.get(campo);
  return typeof v === "string" ? v : undefined;
};

/**
 * Corrige un fichaje desde el panel. Corre con la SESION del supervisor/admin: la autorizacion la
 * imponen la RLS y el RPC corregir_fichaje (no se usa service_role). `correccionId` lo genera el
 * cliente para que un reintento no duplique la correccion.
 */
export async function corregirFichajeAccion(
  fichajeId: string,
  correccionId: string,
  datos: FormData,
): Promise<ResultadoCorreccion> {
  const supabase = await crearClienteServidor();
  const r = await corregirFichaje(supabase, {
    fichajeId,
    correccionId,
    tipo: texto(datos, "tipo"),
    fecha: texto(datos, "fecha"),
    hora: texto(datos, "hora"),
    motivo: texto(datos, "motivo"),
  });
  if (r.ok) revalidatePath("/panel/fichajes");
  return r;
}
