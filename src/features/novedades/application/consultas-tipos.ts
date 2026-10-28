import { crearClienteServidor } from "@/shared/supabase/servidor";

import type { Gravedad } from "../domain/tipo-novedad";

export type TipoNovedad = {
  id: string;
  nombre: string;
  gravedad: Gravedad;
  requiere_foto: boolean;
  activo: boolean;
};

/** Todos los tipos de la empresa (RLS), activos e inactivos: el admin gestiona ambos. */
export async function listarTipos(): Promise<TipoNovedad[]> {
  const supabase = await crearClienteServidor();
  const { data } = await supabase
    .from("tipo_novedad")
    .select("id, nombre, gravedad, requiere_foto, activo")
    .order("nombre");
  return (data ?? []) as TipoNovedad[];
}
