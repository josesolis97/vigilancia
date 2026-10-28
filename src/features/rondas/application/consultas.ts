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
      // Sin puntos no se genera nada (insertar_ejecuciones lo omite): no se promete.
      proximas:
        p.activo && (cuenta.get(p.id) ?? 0) > 0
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

export type DetallePlanDatos = {
  plan: FilaPlan & {
    id: string;
    objetivoId: string;
    objetivoNombre: string;
    nombre: string;
    activo: boolean;
    ordenObligatorio: boolean;
  };
  /** Puntos del plan en orden. */
  puntos: { id: string; nombre: string }[];
  /** Puntos activos del objetivo que aun no estan en el plan. */
  disponibles: { id: string; nombre: string }[];
  proximas: string[];
};

export async function obtenerPlan(
  id: string,
  ahora: Date,
): Promise<DetallePlanDatos | null> {
  const supabase = await crearClienteServidor();
  const { data: p } = await supabase
    .from("plan_ronda")
    .select(
      "id, objetivo_id, nombre, activo, orden_obligatorio, frecuencia, cada_n_horas, hora_inicio, hora_fin, horarios, ventana_min, tolerancia_min",
    )
    .eq("id", id)
    .maybeSingle();
  if (!p) return null;
  const [objetivo, enPlan, delObjetivo, tz] = await Promise.all([
    supabase.from("objetivo").select("nombre").eq("id", p.objetivo_id).single(),
    supabase
      .from("plan_ronda_punto")
      .select("punto_control_id, orden")
      .eq("plan_ronda_id", id)
      .order("orden"),
    supabase
      .from("punto_control")
      .select("id, nombre")
      .eq("objetivo_id", p.objetivo_id)
      .eq("activo", true)
      .order("orden_sugerido", { nullsFirst: false })
      .order("nombre"),
    zonaDeLaEmpresa(supabase),
  ]);
  const todos = new Map(
    (delObjetivo.data ?? []).map((x) => [x.id as string, x.nombre as string]),
  );
  // Un punto desactivado despues de agregarlo sigue en el plan: se busca su nombre aparte.
  const idsEnPlan = (enPlan.data ?? []).map(
    (x) => x.punto_control_id as string,
  );
  const faltantes = idsEnPlan.filter((x) => !todos.has(x));
  if (faltantes.length > 0) {
    const { data } = await supabase
      .from("punto_control")
      .select("id, nombre")
      .in("id", faltantes);
    for (const x of data ?? []) todos.set(x.id, `${x.nombre} (inactivo)`);
  }
  const puntos = idsEnPlan.map((pid) => ({
    id: pid,
    nombre: todos.get(pid) ?? "Punto",
  }));
  const usados = new Set(idsEnPlan);
  const hasta = new Date(ahora.getTime() + HORIZONTE_PREVIA_HORAS * 3_600_000);
  return {
    plan: {
      id: p.id,
      objetivoId: p.objetivo_id,
      objetivoNombre: objetivo.data?.nombre ?? "Objetivo",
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
    },
    puntos,
    disponibles: (delObjetivo.data ?? [])
      .filter((x) => !usados.has(x.id))
      .map((x) => ({ id: x.id, nombre: x.nombre })),
    proximas:
      p.activo && puntos.length > 0
        ? generarAgenda(aPlanAgenda(p), ahora, hasta, tz)
            .slice(0, PROXIMAS_A_MOSTRAR)
            .map((e) => e.programadaInicio)
        : [],
  };
}

export async function objetivosActivos(): Promise<
  { id: string; nombre: string }[]
> {
  const supabase = await crearClienteServidor();
  const { data } = await supabase
    .from("objetivo")
    .select("id, nombre")
    .eq("activo", true)
    .order("nombre");
  return data ?? [];
}
