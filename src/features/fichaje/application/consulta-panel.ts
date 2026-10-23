import type { SupabaseClient } from "@supabase/supabase-js";

import {
  completarCadena,
  exigir,
  porLotes,
  traerTodo,
} from "@/shared/supabase/lecturas";
import { TZ_POR_DEFECTO } from "@/shared/tiempo/formato";
import { limitesUtc } from "@/shared/tiempo/rango";

import {
  armarTurnos,
  paginar,
  type FilaFichaje,
  type FiltrosFichajes,
  type TurnoPanel,
} from "../domain/panel";

/**
 * Lectura del panel de fichajes (gestion) con la SESION del usuario: la RLS y la vista
 * panel_fichajes (solo gestion) acotan todo a su empresa; un guardia no obtiene nada. Nunca se
 * usa service_role. La vista no expone coordenadas: solo distancia al objetivo y precision.
 */

export type Opcion = { id: string; nombre: string };

export type DatosPanelFichajes = {
  tz: string;
  pagina: ReturnType<typeof paginar<TurnoPanel>>;
  objetivos: Opcion[];
  guardias: Opcion[];
};

const COLUMNAS =
  "id, guardia_id, guardia_nombre, objetivo_id, objetivo_nombre, tipo, dispositivo_en, servidor_en, precision_m, fuera_de_zona, precision_baja, distancia_m, radio_m, corrige_a, motivo_correccion, registrado_por_nombre";

const DIA_MS = 86_400_000;

const texto = (v: unknown, defecto = "") =>
  typeof v === "string" ? v : defecto;
/** PostgREST devuelve "+00:00": se normaliza a ISO con Z para comparar y mostrar. */
const iso = (v: unknown) => new Date(texto(v)).toISOString();
const nulable = (v: unknown) => (typeof v === "string" ? v : null);
const numeroONulo = (v: unknown) => (typeof v === "number" ? v : null);

export async function cargarPanelFichajes(
  supabase: SupabaseClient,
  f: FiltrosFichajes,
): Promise<DatosPanelFichajes> {
  const empresa = await supabase.from("empresa").select("tz").maybeSingle();
  const tz = texto(empresa.data?.tz, TZ_POR_DEFECTO);
  const limites = limitesUtc(f.desde, f.hasta, tz);
  const inicio = Date.parse(limites.inicio);
  const fin = Date.parse(limites.fin);

  const acotar = {
    ...(f.objetivoId ? { objetivo_id: f.objetivoId } : {}),
    ...(f.guardiaId ? { guardia_id: f.guardiaId } : {}),
  };

  // Se piden eventos con un dia de margen a cada lado: un turno pertenece al dia de su ingreso,
  // pero su egreso (o, si se leyo solo el egreso, su ingreso) puede caer en el dia vecino.
  const desdeIso = new Date(inicio - DIA_MS).toISOString();
  const hastaIso = new Date(fin + DIA_MS).toISOString();

  const [filas, abiertas, objetivos, guardias] = await Promise.all([
    completarCadena(
      await traerTodo((d, h) =>
        supabase
          .from("panel_fichajes")
          .select(COLUMNAS)
          .match(acotar)
          .gte("dispositivo_en", desdeIso)
          .lt("dispositivo_en", hastaIso)
          .order("dispositivo_en")
          .order("seq")
          .range(d, h),
      ),
      (ids) =>
        porLotes(ids, async (lote) =>
          exigir(
            await supabase
              .from("panel_fichajes")
              .select(COLUMNAS)
              .match(acotar)
              .in("id", lote),
          ),
        ),
      (ids) =>
        porLotes(ids, async (lote) =>
          exigir(
            await supabase
              .from("panel_fichajes")
              .select(COLUMNAS)
              .match(acotar)
              .in("corrige_a", lote),
          ),
        ),
    ),
    supabase.from("turno_abierto").select("fichaje_id").match(acotar),
    supabase.from("objetivo").select("id, nombre").order("nombre"),
    supabase
      .from("perfil")
      .select("id, nombre")
      .eq("rol", "guardia")
      .order("nombre"),
  ]);
  if (abiertas.error) throw new Error(abiertas.error.message);

  const dominio: FilaFichaje[] = filas.map((r) => ({
    id: texto(r.id),
    guardiaId: texto(r.guardia_id),
    guardia: texto(r.guardia_nombre, "Guardia"),
    objetivoId: texto(r.objetivo_id),
    objetivo: texto(r.objetivo_nombre, "Objetivo"),
    tipo: r.tipo === "egreso" ? "egreso" : "ingreso",
    instante: iso(r.dispositivo_en),
    servidorEn: iso(r.servidor_en),
    precisionM: Number(r.precision_m ?? 0),
    distanciaM: numeroONulo(r.distancia_m),
    radioM: numeroONulo(r.radio_m),
    fueraDeZona: r.fuera_de_zona === true,
    precisionBaja: r.precision_baja === true,
    corrigeA: nulable(r.corrige_a),
    motivo: nulable(r.motivo_correccion),
    registradoPor: nulable(r.registrado_por_nombre),
  }));

  const abiertos = new Set(
    (abiertas.data ?? []).map((a) => texto(a.fichaje_id)),
  );
  const turnos = armarTurnos(dominio, abiertos).filter((t) => {
    const arranque = Date.parse((t.ingreso ?? t.egreso)!.instante);
    return arranque >= inicio && arranque < fin;
  });

  return {
    tz,
    pagina: paginar(turnos, f.pagina),
    objetivos: (objetivos.data ?? []) as Opcion[],
    guardias: (guardias.data ?? []) as Opcion[],
  };
}
