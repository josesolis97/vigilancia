import { crearClienteServidor } from "@/shared/supabase/servidor";
import { TZ_POR_DEFECTO } from "@/shared/tiempo/formato";

import { generarAgenda, rangoDiaLocal } from "../domain/agenda";
import type { EstadoRonda } from "../domain/plan";
import { aPlanAgenda, type FilaPlan } from "../domain/plan-agenda";

export type PlanListado = FilaPlan & {
  id: string;
  objetivoId: string;
  objetivoNombre: string;
  nombre: string;
  activo: boolean;
  ordenObligatorio: boolean;
  totalPuntos: number;
  /** Proximos inicios (ISO UTC), calculados con la misma agenda que la generacion. */
  proximas: string[];
};

export type EjecucionHoy = {
  id: string;
  programadaInicio: string;
  ventanaFin: string;
  estado: EstadoRonda;
  sincronizadaTarde: boolean;
  objetivoNombre: string;
  planNombre: string;
};

const PROXIMAS_A_MOSTRAR = 3;
const HORIZONTE_PREVIA_HORAS = 48;

async function zonaDeLaEmpresa(
  supabase: Awaited<ReturnType<typeof crearClienteServidor>>,
): Promise<string> {
  const { data } = await supabase.from("empresa").select("tz").maybeSingle();
  return data?.tz ?? TZ_POR_DEFECTO;
}

// RLS filtra por empresa y rol (el guardia solo veria sus objetivos asignados).
export async function listarPlanes(ahora: Date): Promise<PlanListado[]> {
  const supabase = await crearClienteServidor();
  const [planes, objetivos, puntos, tz] = await Promise.all([
    supabase
      .from("plan_ronda")
      .select(
        "id, objetivo_id, nombre, activo, orden_obligatorio, frecuencia, cada_n_horas, hora_inicio, hora_fin, horarios, ventana_min, tolerancia_min",
      )
      .order("nombre"),
    supabase.from("objetivo").select("id, nombre"),
    supabase.from("plan_ronda_punto").select("plan_ronda_id"),
    zonaDeLaEmpresa(supabase),
  ]);
  const nombres = new Map(
    (objetivos.data ?? []).map((o) => [o.id as string, o.nombre as string]),
  );
  const cuenta = new Map<string, number>();
  for (const p of puntos.data ?? []) {
    cuenta.set(p.plan_ronda_id, (cuenta.get(p.plan_ronda_id) ?? 0) + 1);
  }
  const hasta = new Date(ahora.getTime() + HORIZONTE_PREVIA_HORAS * 3_600_000);
  return (planes.data ?? [])
    .map((p) => ({
      id: p.id,
      objetivoId: p.objetivo_id,
      objetivoNombre: nombres.get(p.objetivo_id) ?? "Objetivo",
      nombre: p.nombre,
      activo: p.activo,
      ordenObligatorio: p.orden_obligatorio,
      frecuencia: p.frecuencia,
      cada_n_horas: p.cada_n_horas,
      hora_inicio: p.hora_inicio,
      hora_fin: p.hora_fin,
      horarios: p.horarios,
      ventana_min: p.ventana_min,
      tolerancia_min: p.tolerancia_min,
      totalPuntos: cuenta.get(p.id) ?? 0,
      proximas: p.activo
        ? generarAgenda(aPlanAgenda(p), ahora, hasta, tz)
            .slice(0, PROXIMAS_A_MOSTRAR)
            .map((e) => e.programadaInicio)
        : [],
    }))
    .sort(
      (a, b) =>
        a.objetivoNombre.localeCompare(b.objetivoNombre) ||
        a.nombre.localeCompare(b.nombre),
    );
}

/** Ejecuciones con inicio dentro del dia calendario local de `ahora`. */
export async function ejecucionesDeHoy(ahora: Date): Promise<EjecucionHoy[]> {
  const supabase = await crearClienteServidor();
  const tz = await zonaDeLaEmpresa(supabase);
  const { desde, hasta } = rangoDiaLocal(ahora, tz);
  const [ejecuciones, objetivos] = await Promise.all([
    supabase
      .from("ronda_ejecucion")
      .select(
        "id, programada_inicio, ventana_fin, estado, sincronizada_tarde, objetivo_id, snapshot",
      )
      .gte("programada_inicio", desde.toISOString())
      .lt("programada_inicio", hasta.toISOString())
      .order("programada_inicio"),
    supabase.from("objetivo").select("id, nombre"),
  ]);
  const nombres = new Map(
    (objetivos.data ?? []).map((o) => [o.id as string, o.nombre as string]),
  );
  return (ejecuciones.data ?? []).map((e) => ({
    id: e.id,
    programadaInicio: e.programada_inicio,
    ventanaFin: e.ventana_fin,
    estado: e.estado,
    sincronizadaTarde: e.sincronizada_tarde,
    objetivoNombre: nombres.get(e.objetivo_id) ?? "Objetivo",
    planNombre: (e.snapshot as { nombre?: string }).nombre ?? "Ronda",
  }));
}
