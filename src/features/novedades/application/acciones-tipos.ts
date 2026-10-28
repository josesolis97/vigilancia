"use server";

import { revalidatePath } from "next/cache";

import { crearClienteServidor } from "@/shared/supabase/servidor";

import { validarTipoNovedad } from "../domain/tipo-novedad";

export type EstadoTipo = {
  errores: Record<string, string>;
  mensaje: string | null;
  ok: boolean;
};

const SIN_PERMISO =
  "No se pudo guardar (solo un administrador puede gestionar los tipos).";
const NOMBRE_DUPLICADO = "Ya existe un tipo con ese nombre.";

function aCrudo(datos: FormData): Record<string, string> {
  return Object.fromEntries(
    [...datos.entries()].filter(([, v]) => typeof v === "string"),
  ) as Record<string, string>;
}

function fallo(mensaje: string, errores: Record<string, string> = {}) {
  return { errores, mensaje, ok: false } satisfies EstadoTipo;
}

function traducir(error: { code?: string }): EstadoTipo {
  return fallo(error.code === "23505" ? NOMBRE_DUPLICADO : SIN_PERMISO);
}

function refrescar() {
  revalidatePath("/panel/configuracion/novedades");
}

export async function crearTipo(
  _previo: EstadoTipo,
  datos: FormData,
): Promise<EstadoTipo> {
  const r = validarTipoNovedad(aCrudo(datos));
  if (!r.ok) return { errores: r.errores, mensaje: null, ok: false };
  const supabase = await crearClienteServidor();
  const { data: claims } = await supabase.auth.getClaims();
  const { error } = await supabase
    .from("tipo_novedad")
    .insert({ ...r.valor, empresa_id: claims?.claims?.empresa_id });
  if (error) return traducir(error);
  refrescar();
  return { errores: {}, mensaje: null, ok: true };
}

export async function actualizarTipo(
  id: string,
  _previo: EstadoTipo,
  datos: FormData,
): Promise<EstadoTipo> {
  const r = validarTipoNovedad(aCrudo(datos));
  if (!r.ok) return { errores: r.errores, mensaje: null, ok: false };
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("tipo_novedad")
    .update(r.valor)
    .eq("id", id)
    .select("id");
  if (error) return traducir(error);
  if (!data?.length) return fallo(SIN_PERMISO);
  refrescar();
  return { errores: {}, mensaje: null, ok: true };
}

export async function cambiarActivoTipo(id: string, activo: boolean) {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("tipo_novedad")
    .update({ activo })
    .eq("id", id)
    .select("id");
  if (error || !data?.length) throw new Error("no se pudo cambiar el estado");
  refrescar();
}

/** Borrado fisico: solo si ninguna novedad lo usa (la FK lo impide si no). */
export async function eliminarTipo(id: string) {
  const supabase = await crearClienteServidor();
  const { error, data } = await supabase
    .from("tipo_novedad")
    .delete()
    .eq("id", id)
    .select("id");
  if (error?.code === "23503") {
    throw new Error("El tipo tiene novedades registradas: dejalo desactivado.");
  }
  if (error || !data?.length) throw new Error("no se pudo eliminar");
  refrescar();
}
