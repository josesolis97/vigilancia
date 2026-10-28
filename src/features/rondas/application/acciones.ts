"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { crearClienteServidor } from "@/shared/supabase/servidor";

import { validarPlan } from "../domain/plan";

export type EstadoPlan = {
  errores: Record<string, string>;
  mensaje: string | null;
  /** true cuando se guardo bien (para avisar con un toast de exito). */
  ok: boolean;
};

export type ResultadoPuntos = { ok: true } | { ok: false; mensaje: string };

function aCrudo(datos: FormData): Record<string, string> {
  return Object.fromEntries(
    [...datos.entries()].filter(([, v]) => typeof v === "string"),
  ) as Record<string, string>;
}

// La autorizacion real (supervisor/admin de la empresa) la impone RLS.
const SIN_PERMISO: EstadoPlan = {
  errores: {},
  mensaje: "No se pudo guardar (permisos o datos inválidos).",
  ok: false,
};

export async function crearPlan(
  _previo: EstadoPlan,
  datos: FormData,
): Promise<EstadoPlan> {
  const crudo = aCrudo(datos);
  const r = validarPlan(crudo);
  const objetivoId = (crudo.objetivo_id ?? "").trim();
  if (!r.ok || !objetivoId) {
    return {
      errores: {
        ...(r.ok ? {} : r.errores),
        ...(objetivoId ? {} : { objetivo_id: "Elegí un objetivo." }),
      },
      mensaje: null,
      ok: false,
    };
  }
  const supabase = await crearClienteServidor();
  const { data: claims } = await supabase.auth.getClaims();
  const { data, error } = await supabase
    .from("plan_ronda")
    .insert({
      ...r.valor,
      objetivo_id: objetivoId,
      empresa_id: claims?.claims?.empresa_id,
    })
    .select("id")
    .single();
  if (error || !data) return SIN_PERMISO;
  revalidatePath("/panel/rondas");
  redirect(`/panel/rondas/${data.id}`);
}

export async function actualizarPlan(
  planId: string,
  _previo: EstadoPlan,
  datos: FormData,
): Promise<EstadoPlan> {
  const r = validarPlan(aCrudo(datos));
  if (!r.ok) return { errores: r.errores, mensaje: null, ok: false };
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase
    .from("plan_ronda")
    .update(r.valor)
    .eq("id", planId)
    .select("id");
  if (error || !data?.length) return SIN_PERMISO;
  revalidatePath("/panel/rondas");
  revalidatePath(`/panel/rondas/${planId}`);
  return { errores: {}, mensaje: null, ok: true };
}

/** Baja logica: los planes no se borran (las ejecuciones guardan su historia). */
export async function cambiarActivoPlan(planId: string, activo: boolean) {
  const supabase = await crearClienteServidor();
  const { error } = await supabase
    .from("plan_ronda")
    .update({ activo })
    .eq("id", planId);
  if (error) throw new Error(error.message);
  revalidatePath("/panel/rondas");
  revalidatePath(`/panel/rondas/${planId}`);
}

const MOTIVOS_PUNTOS: Record<string, string> = {
  punto_invalido:
    "Algún punto ya no está activo o no pertenece al objetivo del plan.",
  puntos_duplicados: "Hay un punto repetido en la lista.",
};

export async function guardarPuntosPlan(
  planId: string,
  puntoIds: string[],
): Promise<ResultadoPuntos> {
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("guardar_puntos_plan", {
    p_plan_id: planId,
    p_puntos: puntoIds,
  });
  if (error) {
    const clave = Object.keys(MOTIVOS_PUNTOS).find((k) =>
      error.message.includes(k),
    );
    return {
      ok: false,
      mensaje: clave
        ? MOTIVOS_PUNTOS[clave]
        : "No se pudieron guardar los puntos (permisos o datos inválidos).",
    };
  }
  revalidatePath("/panel/rondas");
  revalidatePath(`/panel/rondas/${planId}`);
  return { ok: true };
}
