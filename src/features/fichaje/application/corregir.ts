import type { SupabaseClient } from "@supabase/supabase-js";

import { TZ_POR_DEFECTO } from "@/shared/tiempo/formato";

import { validarCorreccion, type TipoFichaje } from "../domain/panel";

/**
 * Caso de uso «corregir un fichaje» desde el panel. Usa la SESION del supervisor/admin: la RLS
 * (vista panel_fichajes, solo gestion) y el RPC corregir_fichaje (corrige_a, hechos inmutables)
 * son la autorizacion real; aca se valida la entrada y se traducen los errores a mensajes.
 */

export type SolicitudCorreccion = {
  /** Version vigente del fichaje que se corrige. */
  fichajeId: string;
  /** UUID generado por el cliente: reintentar no duplica. */
  correccionId: string;
  tipo?: string;
  fecha?: string;
  hora?: string;
  motivo?: string;
};

export type ResultadoCorreccion =
  | { ok: true; id: string }
  | { ok: false; mensaje: string; errores?: Record<string, string> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const NO_ENCONTRADO: ResultadoCorreccion = {
  ok: false,
  mensaje: "No encontramos ese fichaje.",
};
const YA_CORREGIDO: ResultadoCorreccion = {
  ok: false,
  mensaje:
    "Este fichaje ya fue corregido. Recargá la página y corregí la versión vigente.",
  errores: { general: "Este fichaje ya fue corregido por otra persona." },
};

export async function corregirFichaje(
  supabase: SupabaseClient,
  s: SolicitudCorreccion,
  ahora: Date = new Date(),
): Promise<ResultadoCorreccion> {
  if (!UUID.test(s.fichajeId) || !UUID.test(s.correccionId)) {
    return NO_ENCONTRADO;
  }

  const [fichaje, posterior, empresa] = await Promise.all([
    supabase
      .from("panel_fichajes")
      .select("id, tipo, dispositivo_en")
      .eq("id", s.fichajeId)
      .maybeSingle(),
    supabase
      .from("panel_fichajes")
      .select("id")
      .eq("corrige_a", s.fichajeId)
      .maybeSingle(),
    supabase.from("empresa").select("tz").maybeSingle(),
  ]);
  if (fichaje.error || !fichaje.data) return NO_ENCONTRADO;
  // Una correccion con el mismo id es un reintento (idempotente); cualquier otra es un conflicto.
  if (posterior.data && posterior.data.id !== s.correccionId) {
    return YA_CORREGIDO;
  }

  const v = validarCorreccion(s, {
    tz: typeof empresa.data?.tz === "string" ? empresa.data.tz : TZ_POR_DEFECTO,
    ahora,
    actual: {
      tipo: fichaje.data.tipo as TipoFichaje,
      instante: new Date(fichaje.data.dispositivo_en as string).toISOString(),
    },
  });
  if (!v.ok) {
    return {
      ok: false,
      mensaje: v.errores.general ?? "Revisá los datos del formulario.",
      errores: v.errores,
    };
  }

  const { error } = await supabase.rpc("corregir_fichaje", {
    p_id: s.correccionId,
    p_corrige_a: s.fichajeId,
    p_tipo: v.valor.tipo,
    p_dispositivo_en: v.valor.dispositivoEn,
    p_motivo: v.valor.motivo,
  });
  if (error) {
    if (/fichaje_ya_corregido/.test(error.message)) return YA_CORREGIDO;
    if (error.code === "42501") {
      return {
        ok: false,
        mensaje: "No tenés permiso para corregir este fichaje.",
      };
    }
    return {
      ok: false,
      mensaje: "No se pudo guardar la corrección. Probá de nuevo.",
    };
  }
  return { ok: true, id: s.correccionId };
}
