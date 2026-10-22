import { crearClienteServidor } from "@/shared/supabase/servidor";

export type GuardiaEnTurno = {
  guardia: string;
  objetivo: string;
  desde: string;
};

export type Resumen = {
  objetivosActivos: number;
  puntosActivos: number;
  enTurno: GuardiaEnTurno[];
};

// RLS acota todo a la empresa del usuario (supervisor/admin ven toda la empresa).
export async function obtenerResumen(): Promise<Resumen> {
  const supabase = await crearClienteServidor();
  const [objetivos, puntos, turnos, perfiles, nombresObjetivo] =
    await Promise.all([
      supabase
        .from("objetivo")
        .select("id", { count: "exact", head: true })
        .eq("activo", true),
      supabase
        .from("punto_control")
        .select("id", { count: "exact", head: true })
        .eq("activo", true),
      supabase
        .from("turno_abierto")
        .select("guardia_id, objetivo_id, desde")
        .order("desde"),
      supabase.from("perfil").select("id, nombre"),
      supabase.from("objetivo").select("id, nombre"),
    ]);
  const guardias = new Map(
    (perfiles.data ?? []).map((p) => [p.id as string, p.nombre as string]),
  );
  const objetivosPorId = new Map(
    (nombresObjetivo.data ?? []).map((o) => [
      o.id as string,
      o.nombre as string,
    ]),
  );
  return {
    objetivosActivos: objetivos.count ?? 0,
    puntosActivos: puntos.count ?? 0,
    enTurno: (turnos.data ?? []).map((t) => ({
      guardia: guardias.get(t.guardia_id as string) ?? "Guardia",
      objetivo: objetivosPorId.get(t.objetivo_id as string) ?? "Objetivo",
      desde: t.desde as string,
    })),
  };
}
