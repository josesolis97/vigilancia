"use server";

import { revalidatePath } from "next/cache";

import { crearClienteServidor } from "@/shared/supabase/servidor";

import { validarCorreccion } from "../domain/validar-novedad";
import {
  motivoDeErrorNovedad,
  MSG_NOVEDAD,
  type DatosNovedadEnvio,
  type ResultadoRegistro,
} from "./registrar";

function refrescar() {
  revalidatePath("/guardia/novedades");
  revalidatePath("/panel/novedades");
}

// Todas las reglas (turno, tipo activo, requiere_foto, objetivo) las impone la RPC.
export async function registrarNovedad(
  datos: DatosNovedadEnvio & { adjuntosDeclarados: number },
): Promise<ResultadoRegistro> {
  const supabase = await crearClienteServidor();
  const { data, error } = await supabase.rpc("registrar_novedad", {
    p_id: datos.id,
    p_objetivo_id: datos.objetivoId,
    p_tipo_novedad_id: datos.tipoId,
    p_texto: datos.texto,
    p_adjuntos_declarados: datos.adjuntosDeclarados,
    p_dispositivo_en: datos.dispositivoEn,
    p_lat: datos.posicion?.lat ?? null,
    p_lng: datos.posicion?.lng ?? null,
    p_precision_m: datos.posicion?.precisionM ?? null,
  });
  if (error || !data) {
    return { ok: false, motivo: motivoDeErrorNovedad(error?.message ?? "") };
  }
  refrescar();
  return {
    ok: true,
    novedadId: data.id as string,
    empresaId: data.empresa_id as string,
  };
}

export type EstadoCorreccion = {
  errores: Record<string, string>;
  mensaje: string | null;
  ok: boolean;
};

export async function corregirNovedad(
  originalId: string,
  _previo: EstadoCorreccion,
  datos: FormData,
): Promise<EstadoCorreccion> {
  const v = validarCorreccion({
    tipoId: String(datos.get("tipo") ?? ""),
    texto: String(datos.get("texto") ?? ""),
  });
  if (!v.ok) return { errores: v.errores, mensaje: null, ok: false };
  const supabase = await crearClienteServidor();
  const { error } = await supabase.rpc("corregir_novedad", {
    p_id: crypto.randomUUID(),
    p_corrige_a: originalId,
    p_tipo_novedad_id: v.valor.tipoId,
    p_texto: v.valor.texto,
  });
  if (error) {
    const motivo = motivoDeErrorNovedad(error.message);
    return {
      errores: {},
      mensaje:
        motivo === "error"
          ? "No se pudo guardar la corrección."
          : MSG_NOVEDAD[motivo],
      ok: false,
    };
  }
  refrescar();
  revalidatePath(`/panel/novedades/${originalId}`);
  return { errores: {}, mensaje: null, ok: true };
}
