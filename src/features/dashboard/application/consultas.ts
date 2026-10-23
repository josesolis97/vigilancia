import type { SupabaseClient } from "@supabase/supabase-js";

import { esGravedad } from "@/features/novedades/domain/tipo-novedad";

import type {
  DatosPanel,
  EscaneoInvalido,
  EstadoRondaPanel,
  FiltroPanel,
  GuardiaEnTurno,
  NovedadReciente,
  RondaHoy,
} from "../domain/panel";

/**
 * Consultas del dashboard sobre las vistas `panel_*` (security_invoker: la RLS de las tablas
 * de origen aplica con la sesion del usuario, asi que cada empresa ve solo lo suyo). Todas
 * reciben el cliente Supabase de la sesion; los estados vacios son listas vacias, no errores.
 */

export const LIMITE_NOVEDADES = 15;
export const LIMITE_ESCANEOS = 15;

type Fila = Record<string, unknown>;

const texto = (v: unknown) => (typeof v === "string" ? v : "");
const textoONulo = (v: unknown) => (typeof v === "string" ? v : null);

function filtrar<T extends { eq(c: string, v: string): T }>(
  consulta: T,
  filtro: FiltroPanel,
): T {
  return filtro.objetivoId
    ? consulta.eq("objetivo_id", filtro.objetivoId)
    : consulta;
}

function exigir<T>(r: { data: T[] | null; error: { message: string } | null }) {
  if (r.error) throw new Error(r.error.message);
  return r.data ?? [];
}

export async function guardiasEnTurno(
  supabase: SupabaseClient,
  filtro: FiltroPanel,
): Promise<GuardiaEnTurno[]> {
  const filas = exigir<Fila>(
    await filtrar(
      supabase
        .from("panel_guardias_en_turno")
        .select(
          "guardia_id, guardia_nombre, objetivo_id, objetivo_nombre, desde, fuera_de_zona, precision_baja",
        ),
      filtro,
    ).order("desde", { ascending: true }),
  );
  return filas.map((f) => ({
    guardiaId: texto(f.guardia_id),
    guardia: texto(f.guardia_nombre),
    objetivoId: texto(f.objetivo_id),
    objetivo: texto(f.objetivo_nombre),
    desde: texto(f.desde),
    fueraDeZona: f.fuera_de_zona === true,
    precisionBaja: f.precision_baja === true,
  }));
}

export async function rondasDeHoy(
  supabase: SupabaseClient,
  filtro: FiltroPanel,
): Promise<RondaHoy[]> {
  const filas = exigir<Fila>(
    await filtrar(
      supabase
        .from("panel_rondas_hoy")
        .select(
          "ejecucion_id, objetivo_id, objetivo_nombre, plan_nombre, programada_inicio, ventana_fin, estado, estado_efectivo, puntos_total, puntos_ok, sincronizada_tarde",
        ),
      filtro,
    ).order("programada_inicio", { ascending: true }),
  );
  return filas.map((f) => ({
    id: texto(f.ejecucion_id),
    objetivoId: texto(f.objetivo_id),
    objetivo: texto(f.objetivo_nombre),
    plan: texto(f.plan_nombre),
    programadaInicio: texto(f.programada_inicio),
    ventanaFin: texto(f.ventana_fin),
    estado: f.estado as EstadoRondaPanel,
    estadoEfectivo: f.estado_efectivo as EstadoRondaPanel,
    puntosTotal: Number(f.puntos_total ?? 0),
    puntosOk: Number(f.puntos_ok ?? 0),
    sincronizadaTarde: f.sincronizada_tarde === true,
  }));
}

export async function novedadesRecientes(
  supabase: SupabaseClient,
  filtro: FiltroPanel,
  limite = LIMITE_NOVEDADES,
): Promise<NovedadReciente[]> {
  const filas = exigir<Fila>(
    await filtrar(
      supabase
        .from("panel_novedades_recientes")
        .select(
          "id, objetivo_id, objetivo_nombre, guardia_nombre, tipo_nombre, gravedad, texto, servidor_en, corregida",
        ),
      filtro,
    )
      .order("servidor_en", { ascending: false })
      .order("seq", { ascending: false })
      .limit(limite),
  );
  return filas.map((f) => ({
    id: texto(f.id),
    objetivoId: texto(f.objetivo_id),
    objetivo: texto(f.objetivo_nombre),
    guardia: texto(f.guardia_nombre),
    tipo: texto(f.tipo_nombre),
    gravedad: esGravedad(f.gravedad) ? f.gravedad : "info",
    texto: texto(f.texto),
    servidorEn: texto(f.servidor_en),
    corregida: f.corregida === true,
  }));
}

export async function escaneosInvalidosHoy(
  supabase: SupabaseClient,
  filtro: FiltroPanel,
  limite = LIMITE_ESCANEOS,
): Promise<EscaneoInvalido[]> {
  const filas = exigir<Fila>(
    await filtrar(
      supabase
        .from("panel_escaneos_invalidos_hoy")
        .select(
          "id, objetivo_id, objetivo_nombre, guardia_nombre, punto_nombre, motivos, distancia_m, reloj_sospechoso, servidor_en",
        ),
      filtro,
    )
      .order("servidor_en", { ascending: false })
      .order("seq", { ascending: false })
      .limit(limite),
  );
  return filas.map((f) => ({
    id: texto(f.id),
    objetivoId: textoONulo(f.objetivo_id),
    objetivo: textoONulo(f.objetivo_nombre),
    guardia: texto(f.guardia_nombre),
    punto: textoONulo(f.punto_nombre),
    motivos: Array.isArray(f.motivos) ? (f.motivos as string[]) : [],
    distanciaM: typeof f.distancia_m === "number" ? f.distancia_m : null,
    relojSospechoso: f.reloj_sospechoso === true,
    servidorEn: texto(f.servidor_en),
  }));
}

export async function obtenerPanel(
  supabase: SupabaseClient,
  filtro: FiltroPanel,
): Promise<DatosPanel> {
  const [enTurno, rondas, novedades, escaneosInvalidos] = await Promise.all([
    guardiasEnTurno(supabase, filtro),
    rondasDeHoy(supabase, filtro),
    novedadesRecientes(supabase, filtro),
    escaneosInvalidosHoy(supabase, filtro),
  ]);
  return { enTurno, rondas, novedades, escaneosInvalidos };
}
