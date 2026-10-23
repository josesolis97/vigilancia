import type { SupabaseClient } from "@supabase/supabase-js";

import { esGravedad } from "@/features/novedades/domain/tipo-novedad";
import { TZ_POR_DEFECTO } from "@/shared/tiempo/formato";
import { limitesUtc } from "@/shared/tiempo/rango";

import type {
  DatosReporte,
  EscaneoFila,
  EstadoRonda,
  FichajeFila,
  NovedadFila,
  RondaFila,
} from "../domain/reporte";

/**
 * Lectura de los hechos del reporte (R8.5). Recibe el cliente Supabase de la SESION del
 * usuario: la RLS acota todo a su empresa (y un objetivo ajeno no se ve, asi que devuelve
 * null). Nunca se usa service_role. Se piden columnas explicitas: lat/lng de fichajes y
 * escaneos no se leen, y tampoco ningun dato personal.
 *
 * El instante de cada hecho es el del dispositivo (`dispositivo_en`, cuando ocurrio), no el
 * de recepcion: un fichaje de las 23:30 sincronizado a la manana siguiente pertenece al dia
 * en que se hizo.
 */

export type PeticionReporte = {
  objetivoId: string;
  desde: string;
  hasta: string;
};

type Fila = Record<string, unknown>;
type Resultado = { data: Fila[] | null; error: { message: string } | null };

const PAGINA = 1000; // tope de filas por respuesta de PostgREST
const LOTE = 100; // ids por filtro .in() (largo de URL)
const MAX_PASOS_CADENA = 20;

const texto = (v: unknown, defecto = "") =>
  typeof v === "string" ? v : defecto;
const numero = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0));

function exigir(r: Resultado): Fila[] {
  if (r.error) throw new Error(r.error.message);
  return r.data ?? [];
}

/** Todas las filas de una consulta ordenada, pagina a pagina. */
async function traerTodo(
  consulta: (desde: number, hasta: number) => PromiseLike<Resultado>,
): Promise<Fila[]> {
  const todas: Fila[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const pagina = exigir(await consulta(desde, desde + PAGINA - 1));
    todas.push(...pagina);
    if (pagina.length < PAGINA) return todas;
  }
}

async function porLotes(
  ids: string[],
  consulta: (lote: string[]) => Promise<Fila[]>,
): Promise<Fila[]> {
  const unicos = [...new Set(ids)];
  const filas: Fila[] = [];
  for (let i = 0; i < unicos.length; i += LOTE) {
    filas.push(...(await consulta(unicos.slice(i, i + LOTE))));
  }
  return filas;
}

/**
 * Agrega a `inicial` las filas encadenadas por `corrige_a` (originales y correcciones, a
 * cualquier profundidad) aunque caigan fuera del rango: una correccion se explica con su
 * original y al reves.
 */
async function completarCadena(
  inicial: Fila[],
  traerPorId: (ids: string[]) => Promise<Fila[]>,
  traerCorrecciones: (ids: string[]) => Promise<Fila[]>,
): Promise<Fila[]> {
  const todas = new Map(inicial.map((f) => [texto(f.id), f]));
  let nuevas = inicial;
  for (let paso = 0; paso < MAX_PASOS_CADENA && nuevas.length > 0; paso++) {
    const originales = nuevas.flatMap((f) =>
      typeof f.corrige_a === "string" && !todas.has(f.corrige_a)
        ? [f.corrige_a]
        : [],
    );
    const [previas, posteriores] = await Promise.all([
      originales.length ? traerPorId(originales) : Promise.resolve([]),
      traerCorrecciones(nuevas.map((f) => texto(f.id))),
    ]);
    nuevas = [...previas, ...posteriores].filter(
      (f) => !todas.has(texto(f.id)),
    );
    for (const f of nuevas) todas.set(texto(f.id), f);
  }
  return [...todas.values()];
}

export async function cargarDatosReporte(
  supabase: SupabaseClient,
  p: PeticionReporte,
): Promise<DatosReporte | null> {
  const objetivo = await supabase
    .from("objetivo")
    .select("id, nombre, direccion")
    .eq("id", p.objetivoId)
    .maybeSingle();
  if (objetivo.error) throw new Error(objetivo.error.message);
  if (!objetivo.data) return null; // no existe o es de otra empresa (RLS)

  const [empresa, marca] = await Promise.all([
    supabase.from("empresa").select("nombre, tz").maybeSingle(),
    supabase
      .from("empresa_marca")
      .select("nombre_visible, color_primario")
      .maybeSingle(),
  ]);
  const tz = texto(empresa.data?.tz, TZ_POR_DEFECTO);
  const limites = limitesUtc(p.desde, p.hasta, tz);
  const enRango = <
    B extends {
      gte: (c: string, v: string) => B;
      lt: (c: string, v: string) => B;
    },
  >(
    q: B,
    columna: string,
  ) => q.gte(columna, limites.inicio).lt(columna, limites.fin);

  // --- Fichajes (con sus correcciones) ---
  const COLS_FICHAJE =
    "id, guardia_id, tipo, dispositivo_en, fuera_de_zona, precision_baja, precision_m, corrige_a";
  const fichajesFilas = await completarCadena(
    await traerTodo((d, h) =>
      enRango(
        supabase
          .from("fichaje")
          .select(COLS_FICHAJE)
          .eq("objetivo_id", p.objetivoId),
        "dispositivo_en",
      )
        .order("seq")
        .range(d, h),
    ),
    (ids) =>
      porLotes(ids, async (lote) =>
        exigir(
          await supabase
            .from("fichaje")
            .select(COLS_FICHAJE)
            .eq("objetivo_id", p.objetivoId)
            .in("id", lote),
        ),
      ),
    (ids) =>
      porLotes(ids, async (lote) =>
        exigir(
          await supabase
            .from("fichaje")
            .select(COLS_FICHAJE)
            .eq("objetivo_id", p.objetivoId)
            .in("corrige_a", lote),
        ),
      ),
  );

  // --- Rondas del rango (por hora programada) ---
  const rondasFilas = await traerTodo((d, h) =>
    enRango(
      supabase
        .from("ronda_ejecucion")
        .select(
          "id, programada_inicio, ventana_fin, estado, sincronizada_tarde, snapshot",
        )
        .eq("objetivo_id", p.objetivoId),
      "programada_inicio",
    )
      .order("programada_inicio")
      .order("id")
      .range(d, h),
  );

  // --- Escaneos: los de esas rondas + los del objetivo sin ronda (rechazados) ---
  const COLS_ESCANEO =
    "id, ronda_ejecucion_id, punto_control_id, guardia_id, dispositivo_en, valido, motivos, distancia_m, precision_m, reloj_sospechoso";
  const idsRondas = rondasFilas.map((r) => texto(r.id));
  const puntosObjetivo = exigir(
    await supabase
      .from("punto_control")
      .select("id, nombre")
      .eq("objetivo_id", p.objetivoId),
  );
  const escaneosDeRondas = await porLotes(idsRondas, (lote) =>
    traerTodo((d, h) =>
      supabase
        .from("escaneo")
        .select(COLS_ESCANEO)
        .in("ronda_ejecucion_id", lote)
        .order("seq")
        .range(d, h),
    ),
  );
  const escaneosSinRonda = await porLotes(
    puntosObjetivo.map((x) => texto(x.id)),
    (lote) =>
      traerTodo((d, h) =>
        enRango(
          supabase
            .from("escaneo")
            .select(COLS_ESCANEO)
            .is("ronda_ejecucion_id", null)
            .in("punto_control_id", lote),
          "dispositivo_en",
        )
          .order("seq")
          .range(d, h),
      ),
  );

  // --- Novedades (con su cadena de correcciones) ---
  const COLS_NOVEDAD =
    "id, guardia_id, tipo_novedad_id, gravedad, texto, corrige_a, dispositivo_en, adjuntos_declarados";
  const novedadesFilas = await completarCadena(
    await traerTodo((d, h) =>
      enRango(
        supabase
          .from("novedad")
          .select(COLS_NOVEDAD)
          .eq("objetivo_id", p.objetivoId),
        "dispositivo_en",
      )
        .order("seq")
        .range(d, h),
    ),
    (ids) =>
      porLotes(ids, async (lote) =>
        exigir(
          await supabase
            .from("novedad")
            .select(COLS_NOVEDAD)
            .eq("objetivo_id", p.objetivoId)
            .in("id", lote),
        ),
      ),
    (ids) =>
      porLotes(ids, async (lote) =>
        exigir(
          await supabase
            .from("novedad")
            .select(COLS_NOVEDAD)
            .eq("objetivo_id", p.objetivoId)
            .in("corrige_a", lote),
        ),
      ),
  );

  // --- Referencias: tipos, fotos y nombres de guardia ---
  const idsNovedades = novedadesFilas.map((n) => texto(n.id));
  const [tipos, adjuntos] = await Promise.all([
    porLotes(
      novedadesFilas.map((n) => texto(n.tipo_novedad_id)),
      async (lote) =>
        exigir(
          await supabase
            .from("tipo_novedad")
            .select("id, nombre")
            .in("id", lote),
        ),
    ),
    porLotes(idsNovedades, async (lote) =>
      exigir(
        await supabase
          .from("novedad_adjunto")
          .select("novedad_id")
          .in("novedad_id", lote),
      ),
    ),
  ]);
  const nombreTipo = new Map(tipos.map((t) => [texto(t.id), texto(t.nombre)]));
  const fotos = new Map<string, number>();
  for (const a of adjuntos) {
    const id = texto(a.novedad_id);
    fotos.set(id, (fotos.get(id) ?? 0) + 1);
  }

  const idsGuardias = [
    ...fichajesFilas.map((f) => texto(f.guardia_id)),
    ...escaneosDeRondas.map((e) => texto(e.guardia_id)),
    ...escaneosSinRonda.map((e) => texto(e.guardia_id)),
    ...novedadesFilas.map((n) => texto(n.guardia_id)),
  ];
  const perfiles = await porLotes(idsGuardias, async (lote) =>
    exigir(await supabase.from("perfil").select("id, nombre").in("id", lote)),
  );

  // --- Mapeo al dominio ---
  const fichajes: FichajeFila[] = fichajesFilas.map((f) => ({
    id: texto(f.id),
    guardiaId: texto(f.guardia_id),
    tipo: f.tipo === "egreso" ? "egreso" : "ingreso",
    instante: texto(f.dispositivo_en),
    fueraDeZona: f.fuera_de_zona === true,
    precisionBaja: f.precision_baja === true,
    precisionM: numero(f.precision_m),
    corrigeA: typeof f.corrige_a === "string" ? f.corrige_a : null,
  }));

  const rondas: RondaFila[] = rondasFilas.map((r) => {
    const snapshot = (r.snapshot ?? {}) as {
      nombre?: unknown;
      puntos?: {
        punto_control_id?: unknown;
        nombre?: unknown;
        orden?: unknown;
      }[];
    };
    return {
      id: texto(r.id),
      plan: texto(snapshot.nombre, "Ronda"),
      inicio: texto(r.programada_inicio),
      ventanaFin: texto(r.ventana_fin),
      estado: r.estado as EstadoRonda,
      sincronizadaTarde: r.sincronizada_tarde === true,
      puntos: (snapshot.puntos ?? []).map((x) => ({
        id: texto(x.punto_control_id),
        nombre: texto(x.nombre),
        orden: numero(x.orden),
      })),
    };
  });

  const escaneos: EscaneoFila[] = [
    ...escaneosDeRondas,
    ...escaneosSinRonda,
  ].map((e) => ({
    id: texto(e.id),
    rondaId:
      typeof e.ronda_ejecucion_id === "string" ? e.ronda_ejecucion_id : null,
    puntoId: typeof e.punto_control_id === "string" ? e.punto_control_id : null,
    guardiaId: texto(e.guardia_id),
    instante: texto(e.dispositivo_en),
    valido: e.valido === true,
    motivos: Array.isArray(e.motivos) ? (e.motivos as string[]) : [],
    distanciaM: typeof e.distancia_m === "number" ? e.distancia_m : null,
    precisionM: numero(e.precision_m),
    relojSospechoso: e.reloj_sospechoso === true,
  }));

  const novedades: NovedadFila[] = novedadesFilas.map((n) => ({
    id: texto(n.id),
    guardiaId: texto(n.guardia_id),
    tipo: nombreTipo.get(texto(n.tipo_novedad_id)) ?? "Tipo",
    gravedad: esGravedad(n.gravedad) ? n.gravedad : "info",
    texto: texto(n.texto),
    corrigeA: typeof n.corrige_a === "string" ? n.corrige_a : null,
    instante: texto(n.dispositivo_en),
    fotos: fotos.get(texto(n.id)) ?? 0,
    fotosDeclaradas: numero(n.adjuntos_declarados),
  }));

  return {
    empresa: { nombre: texto(empresa.data?.nombre, "Empresa"), tz },
    marca: {
      nombreVisible: textoONulo(marca.data?.nombre_visible),
      colorPrimario: textoONulo(marca.data?.color_primario),
    },
    objetivo: {
      id: texto(objetivo.data.id),
      nombre: texto(objetivo.data.nombre),
      direccion: textoONulo(objetivo.data.direccion),
    },
    desde: p.desde,
    hasta: p.hasta,
    limites,
    fichajes,
    rondas,
    escaneos,
    novedades,
    guardias: Object.fromEntries(
      perfiles.map((x) => [texto(x.id), texto(x.nombre)]),
    ),
    puntos: Object.fromEntries(
      puntosObjetivo.map((x) => [texto(x.id), texto(x.nombre)]),
    ),
  };
}

function textoONulo(v: unknown): string | null {
  return typeof v === "string" ? v : null;
}
