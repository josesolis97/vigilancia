"use server";

import { revalidatePath } from "next/cache";

import { crearClienteServidor } from "@/shared/supabase/servidor";

import { validarLogo, validarMarca } from "../domain/validaciones";

export type EstadoMarca = {
  errores: Record<string, string>;
  mensaje: string | null;
  ok: boolean;
};

const MSG_SIN_PERMISO =
  "No se pudo guardar la marca (solo un administrador puede hacerlo).";

function fallo(errores: Record<string, string>, mensaje: string | null) {
  return { errores, mensaje, ok: false } satisfies EstadoMarca;
}

export async function guardarMarca(
  _previo: EstadoMarca,
  datos: FormData,
): Promise<EstadoMarca> {
  const crudo = Object.fromEntries(
    [...datos.entries()].filter(([, v]) => typeof v === "string"),
  ) as Record<string, string>;
  const r = validarMarca(crudo);
  if (!r.ok) return fallo(r.errores, null);

  const supabase = await crearClienteServidor();
  const { data } = await supabase.auth.getClaims();
  const empresaId = data?.claims?.empresa_id as string | undefined;
  if (!empresaId || data?.claims?.rol !== "admin") {
    return fallo({}, MSG_SIN_PERMISO);
  }

  // Logo: subida nueva, quitar el actual, o dejarlo como esta (no se toca la columna).
  const fila: Record<string, string | null> = {
    empresa_id: empresaId,
    nombre_visible: r.valor.nombreVisible,
    color_primario: r.valor.colorPrimario,
    color_acento: r.valor.colorAcento,
  };
  const previo = await supabase
    .from("empresa_marca")
    .select("logo_path")
    .maybeSingle();
  const archivo = datos.get("logo");
  if (archivo instanceof File && archivo.size > 0) {
    const v = validarLogo({ tipo: archivo.type, tamano: archivo.size });
    if (!v.ok) return fallo({ logo: v.error }, null);
    // Nombre nuevo por subida: evita cache del logo anterior.
    const path = `${empresaId}/logo-${crypto.randomUUID()}.${v.extension}`;
    const subida = await supabase.storage
      .from("marca")
      .upload(path, archivo, { contentType: archivo.type });
    if (subida.error) return fallo({}, MSG_SIN_PERMISO);
    fila.logo_path = path;
  } else if (datos.get("quitar_logo") === "on") {
    fila.logo_path = null;
  }

  const { error } = await supabase
    .from("empresa_marca")
    .upsert(fila, { onConflict: "empresa_id" });
  if (error) return fallo({}, MSG_SIN_PERMISO);

  // Limpieza del logo reemplazado/quitado (mejor esfuerzo: no bloquea el guardado).
  const anterior = previo.data?.logo_path as string | null | undefined;
  if (anterior && "logo_path" in fila && fila.logo_path !== anterior) {
    await supabase.storage.from("marca").remove([anterior]);
  }

  // El tema se inyecta en los layouts: hay que revalidarlos.
  revalidatePath("/panel", "layout");
  revalidatePath("/guardia", "layout");
  return { errores: {}, mensaje: "Marca guardada.", ok: true };
}
