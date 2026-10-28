"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { crearClienteServidor } from "@/shared/supabase/servidor";

import { validarObjetivo, validarPunto } from "../domain/validaciones";

export type EstadoFormulario = {
  errores: Record<string, string>;
  mensaje: string | null;
};

function aCrudo(datos: FormData): Record<string, string> {
  return Object.fromEntries(
    [...datos.entries()].filter(([, v]) => typeof v === "string"),
  ) as Record<string, string>;
}

async function contextoAdmin() {
  const supabase = await crearClienteServidor();
  const { data } = await supabase.auth.getClaims();
  const empresaId = data?.claims?.empresa_id as string | undefined;
  return { supabase, empresaId };
}

// La autorizacion real la impone RLS; el error de DB se traduce a mensaje.
const SIN_PERMISO: EstadoFormulario = {
  errores: {},
  mensaje: "No se pudo guardar (permisos o datos invalidos).",
};

export async function crearObjetivo(
  _previo: EstadoFormulario,
  datos: FormData,
): Promise<EstadoFormulario> {
  const r = validarObjetivo(aCrudo(datos));
  if (!r.ok) return { errores: r.errores, mensaje: null };
  const { supabase, empresaId } = await contextoAdmin();
  const { data, error } = await supabase
    .from("objetivo")
    .insert({ ...r.valor, empresa_id: empresaId })
    .select("id")
    .single();
  if (error || !data) return SIN_PERMISO;
  revalidatePath("/panel/objetivos");
  redirect(`/panel/objetivos/${data.id}`);
}

export async function crearPunto(
  objetivoId: string,
  _previo: EstadoFormulario,
  datos: FormData,
): Promise<EstadoFormulario> {
  const r = validarPunto(aCrudo(datos));
  if (!r.ok) return { errores: r.errores, mensaje: null };
  const { supabase, empresaId } = await contextoAdmin();
  const { error } = await supabase
    .from("punto_control")
    .insert({ ...r.valor, objetivo_id: objetivoId, empresa_id: empresaId });
  if (error) return SIN_PERMISO;
  revalidatePath(`/panel/objetivos/${objetivoId}`);
  return { errores: {}, mensaje: "Punto creado." };
}

export async function cambiarActivo(
  tabla: "objetivo" | "punto_control",
  id: string,
  activo: boolean,
  objetivoId: string,
) {
  const supabase = await crearClienteServidor();
  await supabase.from(tabla).update({ activo }).eq("id", id);
  revalidatePath(`/panel/objetivos/${objetivoId}`);
  revalidatePath("/panel/objetivos");
}

/** Punto interior (subsuelo/sotano): sus escaneos no exigen ubicacion. */
export async function cambiarInterior(
  puntoId: string,
  interior: boolean,
  objetivoId: string,
) {
  const supabase = await crearClienteServidor();
  await supabase.from("punto_control").update({ interior }).eq("id", puntoId);
  revalidatePath(`/panel/objetivos/${objetivoId}`);
}

export async function regenerarToken(puntoId: string, objetivoId: string) {
  const supabase = await crearClienteServidor();
  await supabase.rpc("regenerar_token", { p_punto_id: puntoId });
  revalidatePath(`/panel/objetivos/${objetivoId}`);
}

export async function asignarGuardia(objetivoId: string, datos: FormData) {
  const guardiaId = String(datos.get("guardia_id") ?? "");
  if (!guardiaId) return;
  const { supabase, empresaId } = await contextoAdmin();
  await supabase.from("asignacion_objetivo").insert({
    guardia_id: guardiaId,
    objetivo_id: objetivoId,
    empresa_id: empresaId,
  });
  revalidatePath(`/panel/objetivos/${objetivoId}`);
}

export async function quitarGuardia(guardiaId: string, objetivoId: string) {
  const supabase = await crearClienteServidor();
  await supabase
    .from("asignacion_objetivo")
    .delete()
    .eq("guardia_id", guardiaId)
    .eq("objetivo_id", objetivoId);
  revalidatePath(`/panel/objetivos/${objetivoId}`);
}
