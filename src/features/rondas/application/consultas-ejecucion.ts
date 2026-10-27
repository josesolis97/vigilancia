import { crearClienteServidor } from "@/shared/supabase/servidor";
import { TZ_POR_DEFECTO } from "@/shared/tiempo/formato";

import {
  construirDetalle,
  type DetalleEjecucion,
  type EscaneoDetalle,
} from "../domain/detalle-ejecucion";
import type { EstadoRonda } from "../domain/plan";
import type { MotivoInvalido } from "../domain/validar-escaneo";

export type EjecucionDetalle = {
  id: string;
  planNombre: string;
  objetivoNombre: string;
  estado: EstadoRonda;
  sincronizadaTarde: boolean;
  ordenObligatorio: boolean;
  programadaInicio: string;
  ventanaFin: string;
  tz: string;
  detalle: DetalleEjecucion;
};

// RLS: supervisor/admin ven todos los escaneos de su empresa; un guardia solo los propios.
export async function obtenerEjecucion(
  id: string,
): Promise<EjecucionDetalle | null> {
  const supabase = await crearClienteServidor();
  const { data: e } = await supabase
    .from("ronda_ejecucion")
    .select(
      "id, objetivo_id, programada_inicio, ventana_fin, estado, sincronizada_tarde, snapshot",
    )
    .eq("id", id)
    .maybeSingle();
  if (!e) return null;
  const [objetivo, escaneos, empresa] = await Promise.all([
    supabase.from("objetivo").select("nombre").eq("id", e.objetivo_id).single(),
    supabase
      .from("escaneo")
      .select(
        "id, punto_control_id, qr_token_leido, guardia_id, dispositivo_en, servidor_en, precision_m, distancia_m, valido, motivos, reloj_sospechoso, origen_ubicacion, ubicacion_en",
      )
      .eq("ronda_ejecucion_id", id)
      .order("seq"),
    supabase.from("empresa").select("tz").maybeSingle(),
  ]);
  const filas = escaneos.data ?? [];
  const guardiaIds = [...new Set(filas.map((f) => f.guardia_id as string))];
  const nombres = new Map<string, string>();
  if (guardiaIds.length > 0) {
    const { data } = await supabase
      .from("perfil")
      .select("id, nombre")
      .in("id", guardiaIds);
    for (const p of data ?? []) nombres.set(p.id, p.nombre);
  }
  const snap = e.snapshot as {
    nombre?: string;
    orden_obligatorio?: boolean;
    puntos?: { punto_control_id: string; nombre: string; orden: number }[];
  };
  const detalleEscaneos: EscaneoDetalle[] = filas.map((f) => ({
    id: f.id,
    puntoId: f.punto_control_id,
    tokenLeido: f.qr_token_leido,
    guardiaNombre: nombres.get(f.guardia_id) ?? "Guardia",
    dispositivoEn: f.dispositivo_en,
    servidorEn: f.servidor_en,
    precisionM: f.precision_m,
    distanciaM: f.distancia_m,
    valido: f.valido,
    motivos: f.motivos as MotivoInvalido[],
    relojSospechoso: f.reloj_sospechoso,
    origenUbicacion: f.origen_ubicacion,
    ubicacionEn: f.ubicacion_en,
  }));
  return {
    id: e.id,
    planNombre: snap.nombre ?? "Ronda",
    objetivoNombre: objetivo.data?.nombre ?? "Objetivo",
    estado: e.estado,
    sincronizadaTarde: e.sincronizada_tarde,
    ordenObligatorio: snap.orden_obligatorio ?? false,
    programadaInicio: e.programada_inicio,
    ventanaFin: e.ventana_fin,
    tz: empresa.data?.tz ?? TZ_POR_DEFECTO,
    detalle: construirDetalle(
      (snap.puntos ?? []).map((p) => ({
        id: p.punto_control_id,
        nombre: p.nombre,
        orden: p.orden,
      })),
      detalleEscaneos,
      e.ventana_fin,
    ),
  };
}
