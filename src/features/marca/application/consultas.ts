import { crearClienteServidor } from "@/shared/supabase/servidor";
import { SUPABASE_URL } from "@/shared/supabase/entorno";

import type { MarcaConfig } from "../domain/tema";
import { urlPublicaLogo } from "../domain/validaciones";

export type MarcaEmpresa = MarcaConfig & { logoUrl: string | null };

/** Marca de la empresa del usuario (RLS). Sin fila => null => tema por defecto. */
export async function obtenerMarca(): Promise<MarcaEmpresa | null> {
  const supabase = await crearClienteServidor();
  const { data } = await supabase
    .from("empresa_marca")
    .select("nombre_visible, logo_path, color_primario, color_acento")
    .maybeSingle();
  if (!data) return null;
  return {
    nombreVisible: data.nombre_visible,
    logoPath: data.logo_path,
    colorPrimario: data.color_primario,
    colorAcento: data.color_acento,
    logoUrl: urlPublicaLogo(SUPABASE_URL, data.logo_path),
  };
}
