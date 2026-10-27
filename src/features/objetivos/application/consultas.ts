import { crearClienteServidor } from "@/shared/supabase/servidor";

export type Objetivo = {
  id: string;
  nombre: string;
  direccion: string | null;
  lat: number | null;
  lng: number | null;
  activo: boolean;
};

export type Punto = {
  id: string;
  nombre: string;
  lat: number;
  lng: number;
  radio_m: number;
  orden_sugerido: number | null;
  qr_token: string;
  activo: boolean;
  interior: boolean;
};

export type Guardia = { id: string; nombre: string };

// RLS filtra por empresa y rol; estas consultas no repiten esa logica.
export async function listarObjetivos(): Promise<Objetivo[]> {
  const supabase = await crearClienteServidor();
  const { data } = await supabase
    .from("objetivo")
    .select("id, nombre, direccion, lat, lng, activo")
    .order("nombre");
  return data ?? [];
}

export async function obtenerDetalleObjetivo(id: string) {
  const supabase = await crearClienteServidor();
  const [objetivo, puntos, asignados, guardias] = await Promise.all([
    supabase
      .from("objetivo")
      .select("id, nombre, direccion, lat, lng, activo")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("punto_control")
      .select(
        "id, nombre, lat, lng, radio_m, orden_sugerido, qr_token, activo, interior",
      )
      .eq("objetivo_id", id)
      .order("orden_sugerido", { nullsFirst: false })
      .order("nombre"),
    supabase
      .from("asignacion_objetivo")
      .select("guardia_id")
      .eq("objetivo_id", id),
    supabase
      .from("perfil")
      .select("id, nombre")
      .eq("rol", "guardia")
      .eq("activo", true),
  ]);
  if (!objetivo.data) return null;
  const ids = new Set(
    (asignados.data ?? []).map((a) => a.guardia_id as string),
  );
  const todos: Guardia[] = guardias.data ?? [];
  return {
    objetivo: objetivo.data as Objetivo,
    puntos: (puntos.data ?? []) as Punto[],
    asignados: todos.filter((g) => ids.has(g.id)),
    disponibles: todos.filter((g) => !ids.has(g.id)),
  };
}
