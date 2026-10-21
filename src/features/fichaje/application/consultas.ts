import { crearClienteServidor } from "@/shared/supabase/servidor";

export type ObjetivoAsignado = { id: string; nombre: string };
export type TurnoActual = { objetivoId: string; desde: string };

// RLS limita todo a la empresa y a los objetivos asignados al guardia.
export async function obtenerContextoFichaje() {
  const supabase = await crearClienteServidor();
  const [objetivos, turno, empresa] = await Promise.all([
    supabase
      .from("objetivo")
      .select("id, nombre")
      .eq("activo", true)
      .order("nombre"),
    supabase.from("turno_abierto").select("objetivo_id, desde").maybeSingle(),
    supabase.from("empresa").select("precision_max_m").maybeSingle(),
  ]);
  return {
    objetivos: (objetivos.data ?? []) as ObjetivoAsignado[],
    turno: turno.data
      ? ({
          objetivoId: turno.data.objetivo_id,
          desde: turno.data.desde,
        } as TurnoActual)
      : null,
    precisionMaxM: (empresa.data?.precision_max_m as number | undefined) ?? 50,
  };
}
