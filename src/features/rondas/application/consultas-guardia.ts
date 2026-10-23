import { crearClienteServidor } from "@/shared/supabase/servidor";
import { TZ_POR_DEFECTO } from "@/shared/tiempo/formato";

import { rangoDiaLocal } from "../domain/agenda";
import type { EstadoRonda } from "../domain/plan";

export type PuntoRondaGuardia = {
  id: string;
  nombre: string;
  orden: number;
  escaneado: boolean;
  /** Escaneo guardado en el dispositivo, todavia sin confirmar por el servidor. */
  enCola?: boolean;
};

export type RondaGuardia = {
  id: string;
  programadaInicio: string;
  ventanaFin: string;
  estado: EstadoRonda;
  sincronizadaTarde: boolean;
  planNombre: string;
  ordenObligatorio: boolean;
  puntos: PuntoRondaGuardia[];
};

type FilaEjecucion = {
  id: string;
  programada_inicio: string;
  ventana_fin: string;
  estado: EstadoRonda;
  sincronizada_tarde: boolean;
  snapshot: {
    nombre?: string;
    orden_obligatorio?: boolean;
    puntos?: { punto_control_id: string; nombre: string; orden: number }[];
  };
};

type Supabase = Awaited<ReturnType<typeof crearClienteServidor>>;

async function aRondas(
  supabase: Supabase,
  filas: FilaEjecucion[],
): Promise<RondaGuardia[]> {
  if (filas.length === 0) return [];
  // Los escaneos de otros guardias no son legibles por RLS: la RPC devuelve los puntos
  // ya contados de cada ronda (solo validos).
  const { data } = await supabase.rpc("puntos_escaneados", {
    p_ejecuciones: filas.map((f) => f.id),
  });
  const hechos = new Set(
    (data ?? []).map(
      (x: { ronda_ejecucion_id: string; punto_control_id: string }) =>
        `${x.ronda_ejecucion_id}:${x.punto_control_id}`,
    ),
  );
  return filas.map((f) => ({
    id: f.id,
    programadaInicio: f.programada_inicio,
    ventanaFin: f.ventana_fin,
    estado: f.estado,
    sincronizadaTarde: f.sincronizada_tarde,
    planNombre: f.snapshot.nombre ?? "Ronda",
    ordenObligatorio: f.snapshot.orden_obligatorio ?? false,
    puntos: (f.snapshot.puntos ?? [])
      .map((p) => ({
        id: p.punto_control_id,
        nombre: p.nombre,
        orden: p.orden,
        escaneado: hechos.has(`${f.id}:${p.punto_control_id}`),
      }))
      .sort((a, b) => a.orden - b.orden),
  }));
}

const COLUMNAS =
  "id, programada_inicio, ventana_fin, estado, sincronizada_tarde, snapshot";

/** Rondas de hoy del objetivo del turno abierto. Sin turno: null. */
export async function rondasDelTurno(ahora: Date): Promise<{
  objetivoNombre: string;
  rondas: RondaGuardia[];
  tz: string;
} | null> {
  const supabase = await crearClienteServidor();
  const { data: turno } = await supabase
    .from("turno_abierto")
    .select("objetivo_id")
    .maybeSingle();
  if (!turno) return null;
  const [empresa, objetivo] = await Promise.all([
    supabase.from("empresa").select("tz").maybeSingle(),
    supabase
      .from("objetivo")
      .select("nombre")
      .eq("id", turno.objetivo_id)
      .single(),
  ]);
  const tz = empresa.data?.tz ?? TZ_POR_DEFECTO;
  const { desde, hasta } = rangoDiaLocal(ahora, tz);
  const { data } = await supabase
    .from("ronda_ejecucion")
    .select(COLUMNAS)
    .eq("objetivo_id", turno.objetivo_id)
    .gte("programada_inicio", desde.toISOString())
    .lt("programada_inicio", hasta.toISOString())
    .order("programada_inicio");
  return {
    objetivoNombre: objetivo.data?.nombre ?? "Objetivo",
    rondas: await aRondas(supabase, (data ?? []) as FilaEjecucion[]),
    tz,
  };
}

export async function obtenerRondaGuardia(
  id: string,
): Promise<{ ronda: RondaGuardia; tz: string; precisionMaxM: number } | null> {
  const supabase = await crearClienteServidor();
  const [{ data }, empresa] = await Promise.all([
    supabase
      .from("ronda_ejecucion")
      .select(COLUMNAS)
      .eq("id", id)
      .maybeSingle(),
    supabase.from("empresa").select("tz, precision_max_m").maybeSingle(),
  ]);
  if (!data) return null;
  const [ronda] = await aRondas(supabase, [data as FilaEjecucion]);
  return {
    ronda,
    tz: empresa.data?.tz ?? TZ_POR_DEFECTO,
    precisionMaxM: empresa.data?.precision_max_m ?? 50,
  };
}
