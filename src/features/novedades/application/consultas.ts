import { crearClienteServidor } from "@/shared/supabase/servidor";
import { TZ_POR_DEFECTO } from "@/shared/tiempo/formato";

import { armarLibro, type FilaNovedad } from "../domain/armar-libro";
import { cadenaDe, type NovedadLibro } from "../domain/libro";
import { esGravedad, type Gravedad } from "../domain/tipo-novedad";

type Supabase = Awaited<ReturnType<typeof crearClienteServidor>>;

export type TipoElegible = {
  id: string;
  nombre: string;
  gravedad: Gravedad;
  requiere_foto: boolean;
  activo: boolean;
};

const COLUMNAS =
  "id, objetivo_id, guardia_id, registrado_por, tipo_novedad_id, gravedad, texto, servidor_en, dispositivo_en, corrige_a, adjuntos_declarados";
const COLUMNAS_DETALLE = `${COLUMNAS}, lat, lng, precision_m`;

type FilaDetalle = FilaNovedad & {
  lat: number | null;
  lng: number | null;
  precision_m: number | null;
};

async function tzDeEmpresa(supabase: Supabase): Promise<string> {
  const { data } = await supabase.from("empresa").select("tz").maybeSingle();
  return (data?.tz as string | undefined) ?? TZ_POR_DEFECTO;
}

async function enriquecer(
  supabase: Supabase,
  filas: FilaNovedad[],
): Promise<NovedadLibro[]> {
  if (filas.length === 0) return [];
  const ids = filas.map((f) => f.id);
  const personasIds = [
    ...new Set(filas.flatMap((f) => [f.guardia_id, f.registrado_por])),
  ];
  const [objetivos, tipos, personas, adjuntos] = await Promise.all([
    supabase.from("objetivo").select("id, nombre"),
    supabase.from("tipo_novedad").select("id, nombre, activo"),
    // El guardia solo puede leer su propio perfil: para los demas queda el texto neutro.
    supabase.from("perfil").select("id, nombre").in("id", personasIds),
    supabase.from("novedad_adjunto").select("novedad_id").in("novedad_id", ids),
  ]);
  const conteo = new Map<string, number>();
  for (const a of adjuntos.data ?? []) {
    const id = a.novedad_id as string;
    conteo.set(id, (conteo.get(id) ?? 0) + 1);
  }
  return armarLibro(filas, {
    objetivos: new Map((objetivos.data ?? []).map((o) => [o.id, o.nombre])),
    tipos: new Map(
      (tipos.data ?? []).map((t) => [
        t.id,
        { nombre: t.nombre, activo: t.activo },
      ]),
    ),
    personas: new Map((personas.data ?? []).map((p) => [p.id, p.nombre])),
    adjuntos: conteo,
  });
}

/** Tipos de novedad de la empresa (activos e inactivos; el selector oculta los inactivos). */
export async function tiposDeNovedad(): Promise<TipoElegible[]> {
  const supabase = await crearClienteServidor();
  const { data } = await supabase
    .from("tipo_novedad")
    .select("id, nombre, gravedad, requiere_foto, activo")
    .order("nombre");
  return (data ?? []) as TipoElegible[];
}

/** Turno abierto del guardia + tipos para el selector (RLS: solo su empresa). */
export async function contextoNovedadGuardia() {
  const supabase = await crearClienteServidor();
  const [turno, tipos, tz] = await Promise.all([
    supabase.from("turno_abierto").select("objetivo_id").maybeSingle(),
    supabase
      .from("tipo_novedad")
      .select("id, nombre, gravedad, requiere_foto, activo")
      .order("nombre"),
    tzDeEmpresa(supabase),
  ]);
  let objetivo: { id: string; nombre: string } | null = null;
  if (turno.data) {
    const { data } = await supabase
      .from("objetivo")
      .select("id, nombre")
      .eq("id", turno.data.objetivo_id)
      .maybeSingle();
    objetivo = data ?? { id: turno.data.objetivo_id, nombre: "Objetivo" };
  }
  return { objetivo, tipos: (tipos.data ?? []) as TipoElegible[], tz };
}

/** Ultimas novedades de un objetivo (el libro que ve el guardia del puesto). */
export async function libroDelObjetivo(objetivoId: string, limite = 30) {
  const supabase = await crearClienteServidor();
  const { data } = await supabase
    .from("novedad")
    .select(COLUMNAS)
    .eq("objetivo_id", objetivoId)
    .order("servidor_en", { ascending: false })
    .limit(limite);
  const filas = (data ?? []) as FilaNovedad[];
  const novedades = await enriquecer(supabase, filas);
  const corregidas = await idsCorregidos(supabase, novedades);
  return { novedades, corregidas };
}

async function idsCorregidos(
  supabase: Supabase,
  novedades: NovedadLibro[],
): Promise<Set<string>> {
  if (novedades.length === 0) return new Set();
  // Las correcciones pueden caer fuera de la pagina: se consultan aparte.
  const { data } = await supabase
    .from("novedad")
    .select("corrige_a")
    .in(
      "corrige_a",
      novedades.map((n) => n.id),
    );
  return new Set((data ?? []).map((c) => c.corrige_a as string));
}

export type FiltroLibro = {
  objetivoId?: string;
  gravedad?: string;
  pagina?: number;
};
export const TAMANO_PAGINA = 25;

export async function libroDelPanel(filtro: FiltroLibro) {
  const supabase = await crearClienteServidor();
  const pagina = Math.max(1, Math.floor(filtro.pagina ?? 1));
  let q = supabase
    .from("novedad")
    .select(COLUMNAS)
    .order("servidor_en", { ascending: false })
    // Una fila de mas para saber si hay otra pagina.
    .range((pagina - 1) * TAMANO_PAGINA, pagina * TAMANO_PAGINA);
  if (filtro.objetivoId) q = q.eq("objetivo_id", filtro.objetivoId);
  if (filtro.gravedad && esGravedad(filtro.gravedad)) {
    q = q.eq("gravedad", filtro.gravedad);
  }
  const [{ data }, objetivos, tz] = await Promise.all([
    q,
    supabase.from("objetivo").select("id, nombre").order("nombre"),
    tzDeEmpresa(supabase),
  ]);
  const filas = (data ?? []) as FilaNovedad[];
  const novedades = await enriquecer(supabase, filas.slice(0, TAMANO_PAGINA));
  return {
    novedades,
    corregidas: await idsCorregidos(supabase, novedades),
    objetivos: (objetivos.data ?? []) as { id: string; nombre: string }[],
    tz,
    pagina,
    hayMas: filas.length > TAMANO_PAGINA,
  };
}

const MAX_CADENA = 20;

export type FotoNovedad = { id: string; url: string };

export async function detalleNovedad(id: string) {
  const supabase = await crearClienteServidor();
  const { data: base } = await supabase
    .from("novedad")
    .select(COLUMNAS_DETALLE)
    .eq("id", id)
    .maybeSingle();
  if (!base) return null;
  const filas = [base as unknown as FilaDetalle];
  // Hacia atras (correcciones previas) y hacia adelante (posteriores).
  for (let i = 0; i < MAX_CADENA; i++) {
    const previa = filas[0].corrige_a;
    if (!previa) break;
    const { data } = await supabase
      .from("novedad")
      .select(COLUMNAS_DETALLE)
      .eq("id", previa)
      .maybeSingle();
    if (!data) break;
    filas.unshift(data as unknown as FilaDetalle);
  }
  for (let i = 0; i < MAX_CADENA; i++) {
    const { data } = await supabase
      .from("novedad")
      .select(COLUMNAS_DETALLE)
      .eq("corrige_a", filas[filas.length - 1].id)
      .maybeSingle();
    if (!data) break;
    filas.push(data as unknown as FilaDetalle);
  }
  const novedades = await enriquecer(supabase, filas);

  const [adjuntos, tipos, tz] = await Promise.all([
    supabase
      .from("novedad_adjunto")
      .select("id, novedad_id, storage_path")
      .in(
        "novedad_id",
        filas.map((f) => f.id),
      )
      .order("seq"),
    supabase
      .from("tipo_novedad")
      .select("id, nombre, gravedad, requiere_foto, activo")
      .order("nombre"),
    tzDeEmpresa(supabase),
  ]);
  // Fotos: solo por URL firmada de corta vida (el bucket es privado).
  const rutas = (adjuntos.data ?? []).map((a) => a.storage_path as string);
  const firmadas = rutas.length
    ? await supabase.storage.from("novedades").createSignedUrls(rutas, 300)
    : { data: [] };
  const urlPorRuta = new Map(
    (firmadas.data ?? []).map((f) => [f.path, f.signedUrl]),
  );
  const fotos = new Map<string, FotoNovedad[]>();
  for (const a of adjuntos.data ?? []) {
    const url = urlPorRuta.get(a.storage_path as string);
    if (!url) continue;
    const lista = fotos.get(a.novedad_id as string) ?? [];
    lista.push({ id: a.id as string, url });
    fotos.set(a.novedad_id as string, lista);
  }
  const ubicacion = new Map(
    filas.map((f) => [
      f.id,
      f.lat !== null && f.lng !== null
        ? { lat: f.lat, lng: f.lng, precisionM: f.precision_m }
        : null,
    ]),
  );
  return {
    cadena: cadenaDe(id, novedades),
    tipoIds: new Map(filas.map((f) => [f.id, f.tipo_novedad_id])),
    fotos,
    ubicacion,
    tipos: (tipos.data ?? []) as TipoElegible[],
    tz,
    idActual: id,
  };
}
