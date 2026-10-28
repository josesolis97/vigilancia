import {
  GRAVEDADES,
  type Gravedad,
} from "@/features/novedades/domain/tipo-novedad";
import { etiquetaMotivo } from "@/features/rondas/domain/motivos";
import type { MotivoInvalido } from "@/features/rondas/domain/validar-escaneo";

/**
 * Dominio del reporte PDF por objetivo y rango (R8.x): toma los hechos ya leidos con la sesion
 * del usuario (RLS) y arma el modelo que se dibuja. Puro y sin IO. Ningun tipo lleva
 * coordenadas ni datos personales: solo distancias, precision y nombres de guardia.
 */

export type EstadoRonda =
  "pendiente" | "en_curso" | "completa" | "incompleta" | "vencida";

export type FichajeFila = {
  id: string;
  guardiaId: string;
  tipo: "ingreso" | "egreso";
  /** Cuando ocurrio (reloj del dispositivo, ISO). */
  instante: string;
  fueraDeZona: boolean;
  precisionBaja: boolean;
  precisionM: number;
  /** Id del fichaje que este corrige (correccion de supervisor), si lo hay. */
  corrigeA: string | null;
};

export type RondaFila = {
  id: string;
  plan: string;
  inicio: string;
  ventanaFin: string;
  estado: EstadoRonda;
  sincronizadaTarde: boolean;
  /** Puntos de la ronda segun el snapshot de la ejecucion. */
  puntos: { id: string; nombre: string; orden: number }[];
};

export type EscaneoFila = {
  id: string;
  rondaId: string | null;
  puntoId: string | null;
  guardiaId: string;
  instante: string;
  valido: boolean;
  motivos: string[];
  distanciaM: number | null;
  /** null si el escaneo se hizo sin GPS. */
  precisionM: number | null;
  /** Ausente = `actual`. */
  origenUbicacion?: "actual" | "previa" | "sin_gps";
  relojSospechoso: boolean;
};

export type NovedadFila = {
  id: string;
  guardiaId: string;
  tipo: string;
  gravedad: Gravedad;
  texto: string;
  corrigeA: string | null;
  instante: string;
  /** Fotos ya subidas. */
  fotos: number;
  /** Fotos que el guardia declaro al registrar (pueden faltar si aun no sincronizaron). */
  fotosDeclaradas: number;
};

export type DatosReporte = {
  empresa: { nombre: string; tz: string };
  marca: { nombreVisible: string | null; colorPrimario: string | null };
  objetivo: { id: string; nombre: string; direccion: string | null };
  /** Dias locales "AAAA-MM-DD", ambos inclusive. */
  desde: string;
  hasta: string;
  /** El mismo rango como intervalo UTC semiabierto [inicio, fin). */
  limites: { inicio: string; fin: string };
  fichajes: FichajeFila[];
  rondas: RondaFila[];
  escaneos: EscaneoFila[];
  /** Incluye las cadenas de correccion completas, aunque salgan del rango. */
  novedades: NovedadFila[];
  guardias: Record<string, string>;
  puntos: Record<string, string>;
};

// --- Modelo ---------------------------------------------------------------------------------

export type CorreccionFichaje = {
  evento: "ingreso" | "egreso";
  original: { tipo: "ingreso" | "egreso"; instante: string } | null;
};

export type TurnoReporte = {
  guardia: string;
  ingreso: string | null;
  egreso: string | null;
  duracionMin: number | null;
  fueraDeZona: boolean;
  precisionBaja: boolean;
  correcciones: CorreccionFichaje[];
};

export type EscaneoReporte = {
  id: string;
  instante: string;
  punto: string;
  guardia: string;
  valido: boolean;
  /** Etiquetas legibles de los motivos de invalidez. */
  motivos: string[];
  distanciaM: number | null;
  precisionM: number | null;
  origenUbicacion?: "actual" | "previa" | "sin_gps";
  relojSospechoso: boolean;
};

export type RondaReporte = {
  id: string;
  plan: string;
  inicio: string;
  ventanaFin: string;
  /** Estado efectivo a la hora de generar el reporte. */
  estado: EstadoRonda;
  puntosOk: number;
  puntosTotal: number;
  sincronizadaTarde: boolean;
  escaneos: EscaneoReporte[];
};

export type ConteoEstados = Record<EstadoRonda, number>;

export type MiembroNovedad = {
  id: string;
  instante: string;
  guardia: string;
  tipo: string;
  gravedad: Gravedad;
  texto: string;
  fotos: number;
  fotosPendientes: number;
  esCorreccion: boolean;
  fueraDeRango: boolean;
};

export type CadenaNovedad = { miembros: MiembroNovedad[] };

export type ModeloReporte = {
  encabezado: {
    empresa: string;
    color: string;
    objetivo: string;
    direccion: string | null;
    desde: string;
    hasta: string;
    generadoEn: string;
    tz: string;
  };
  fichajes: { turnos: TurnoReporte[]; sinActividad: boolean };
  rondas: {
    total: number;
    porEstado: ConteoEstados;
    cumplimientoPct: number | null;
    detalle: RondaReporte[];
    escaneosFueraDeRonda: EscaneoReporte[];
    sinActividad: boolean;
  };
  novedades: {
    total: number;
    correcciones: number;
    porGravedad: Record<Gravedad, number>;
    cadenas: CadenaNovedad[];
    sinActividad: boolean;
  };
  sinActividad: boolean;
};

// --- Reglas ---------------------------------------------------------------------------------

export const COLOR_POR_DEFECTO = "#1e3a5f";
const HEX = /^#[0-9a-fA-F]{6}$/;

/**
 * Estado al instante del reporte: el cron cierra las vencidas cada 5 min, pero un reporte no
 * debe mostrar "pendiente" una ronda cuya ventana ya paso (mismo criterio que panel_rondas_hoy).
 */
export function estadoEfectivo(
  estado: EstadoRonda,
  ventanaFin: string,
  ahora: Date,
): EstadoRonda {
  const cerrada = new Date(ventanaFin).getTime() < ahora.getTime();
  if (cerrada && estado === "pendiente") return "vencida";
  if (cerrada && estado === "en_curso") return "incompleta";
  return estado;
}

/**
 * % de cumplimiento = completas / rondas ya exigibles (completa + incompleta + vencida).
 * Las que siguen abiertas (pendiente, en_curso) no cuentan en contra. null si no hay ninguna
 * exigible. Un decimal.
 */
export function porcentajeCumplimiento(conteo: ConteoEstados): number | null {
  const exigibles = conteo.completa + conteo.incompleta + conteo.vencida;
  if (exigibles === 0) return null;
  return Math.round((conteo.completa / exigibles) * 1000) / 10;
}

const ms = (iso: string) => new Date(iso).getTime();

function turnosDe(d: DatosReporte): TurnoReporte[] {
  const porId = new Map(d.fichajes.map((f) => [f.id, f]));
  const reemplazados = new Set(
    d.fichajes.flatMap((f) => (f.corrigeA ? [f.corrigeA] : [])),
  );
  const efectivos = d.fichajes
    .filter((f) => !reemplazados.has(f.id))
    .sort(
      (a, b) =>
        ms(a.instante) - ms(b.instante) ||
        (a.tipo === b.tipo ? 0 : a.tipo === "ingreso" ? -1 : 1) ||
        a.id.localeCompare(b.id),
    );

  const nombre = (id: string) => d.guardias[id] ?? "Guardia";
  const turnos: { clave: number; turno: TurnoReporte }[] = [];

  const cerrar = (ing: FichajeFila | null, egr: FichajeFila | null) => {
    const eventos = [ing, egr].filter((e): e is FichajeFila => e !== null);
    const guardiaId = eventos[0].guardiaId;
    turnos.push({
      clave: ms(eventos[0].instante),
      turno: {
        guardia: nombre(guardiaId),
        ingreso: ing?.instante ?? null,
        egreso: egr?.instante ?? null,
        duracionMin:
          ing && egr
            ? Math.round((ms(egr.instante) - ms(ing.instante)) / 60_000)
            : null,
        fueraDeZona: eventos.some((e) => e.fueraDeZona),
        precisionBaja: eventos.some((e) => e.precisionBaja),
        correcciones: eventos
          .filter((e) => e.corrigeA !== null)
          .map((e) => {
            const o = e.corrigeA ? porId.get(e.corrigeA) : undefined;
            return {
              evento: e.tipo,
              original: o ? { tipo: o.tipo, instante: o.instante } : null,
            };
          }),
      },
    });
  };

  const porGuardia = new Map<string, FichajeFila[]>();
  for (const f of efectivos) {
    porGuardia.set(f.guardiaId, [...(porGuardia.get(f.guardiaId) ?? []), f]);
  }
  for (const eventos of porGuardia.values()) {
    let abierto: FichajeFila | null = null;
    for (const e of eventos) {
      if (e.tipo === "ingreso") {
        if (abierto) cerrar(abierto, null);
        abierto = e;
      } else {
        cerrar(abierto, e);
        abierto = null;
      }
    }
    if (abierto) cerrar(abierto, null);
  }
  return turnos
    .sort(
      (a, b) =>
        a.clave - b.clave || a.turno.guardia.localeCompare(b.turno.guardia),
    )
    .map((t) => t.turno);
}

function escaneoDe(
  e: EscaneoFila,
  d: DatosReporte,
  puntosRonda: Map<string, string>,
): EscaneoReporte {
  const nombrePunto = e.puntoId
    ? (puntosRonda.get(e.puntoId) ?? d.puntos[e.puntoId])
    : undefined;
  return {
    id: e.id,
    instante: e.instante,
    punto: nombrePunto ?? "Punto desconocido",
    guardia: d.guardias[e.guardiaId] ?? "Guardia",
    valido: e.valido,
    motivos: e.motivos.map((m) => etiquetaMotivo(m as MotivoInvalido) ?? m),
    distanciaM: e.distanciaM,
    precisionM: e.precisionM,
    origenUbicacion: e.origenUbicacion,
    relojSospechoso: e.relojSospechoso,
  };
}

const porHora = (a: EscaneoReporte, b: EscaneoReporte) =>
  ms(a.instante) - ms(b.instante) || a.id.localeCompare(b.id);

function rondasDe(d: DatosReporte, ahora: Date): ModeloReporte["rondas"] {
  const detalle: RondaReporte[] = [...d.rondas]
    .sort((a, b) => ms(a.inicio) - ms(b.inicio) || a.id.localeCompare(b.id))
    .map((r) => {
      const puntos = new Map(r.puntos.map((p) => [p.id, p.nombre]));
      const suyos = d.escaneos.filter((e) => e.rondaId === r.id);
      // Igual que recalcular_estado: puntos distintos con escaneo valido dentro del snapshot.
      const ok = new Set(
        suyos.flatMap((e) =>
          e.valido && e.puntoId && puntos.has(e.puntoId) ? [e.puntoId] : [],
        ),
      );
      return {
        id: r.id,
        plan: r.plan,
        inicio: r.inicio,
        ventanaFin: r.ventanaFin,
        estado: estadoEfectivo(r.estado, r.ventanaFin, ahora),
        puntosOk: ok.size,
        puntosTotal: r.puntos.length,
        sincronizadaTarde: r.sincronizadaTarde,
        escaneos: suyos.map((e) => escaneoDe(e, d, puntos)).sort(porHora),
      };
    });

  const porEstado: ConteoEstados = {
    pendiente: 0,
    en_curso: 0,
    completa: 0,
    incompleta: 0,
    vencida: 0,
  };
  for (const r of detalle) porEstado[r.estado] += 1;

  const fuera = d.escaneos
    .filter((e) => e.rondaId === null)
    .map((e) => escaneoDe(e, d, new Map()))
    .sort(porHora);

  return {
    total: detalle.length,
    porEstado,
    cumplimientoPct: porcentajeCumplimiento(porEstado),
    detalle,
    escaneosFueraDeRonda: fuera,
    sinActividad: detalle.length === 0 && fuera.length === 0,
  };
}

function novedadesDe(d: DatosReporte): ModeloReporte["novedades"] {
  const inicio = ms(d.limites.inicio);
  const fin = ms(d.limites.fin);
  const enRango = (n: NovedadFila) =>
    ms(n.instante) >= inicio && ms(n.instante) < fin;

  const porId = new Map(d.novedades.map((n) => [n.id, n]));
  const siguiente = new Map(
    d.novedades.flatMap((n) => (n.corrigeA ? [[n.corrigeA, n] as const] : [])),
  );
  const raices = d.novedades.filter(
    (n) => !n.corrigeA || !porId.has(n.corrigeA),
  );

  const cadenas: {
    clave: number;
    cadena: CadenaNovedad;
    filas: NovedadFila[];
  }[] = [];
  for (const raiz of raices) {
    const filas: NovedadFila[] = [];
    // Cadena lineal (indice unico en corrige_a): sin ciclos alcanzables desde una raiz.
    for (
      let actual: NovedadFila | undefined = raiz;
      actual;
      actual = siguiente.get(actual.id)
    ) {
      filas.push(actual);
    }
    if (!filas.some(enRango)) continue;
    cadenas.push({
      clave: ms(raiz.instante),
      filas,
      cadena: {
        miembros: filas.map((n) => ({
          id: n.id,
          instante: n.instante,
          guardia: d.guardias[n.guardiaId] ?? "Guardia",
          tipo: n.tipo,
          gravedad: n.gravedad,
          texto: n.texto,
          fotos: n.fotos,
          fotosPendientes: Math.max(0, n.fotosDeclaradas - n.fotos),
          esCorreccion: n.corrigeA !== null,
          fueraDeRango: !enRango(n),
        })),
      },
    });
  }
  cadenas.sort((a, b) => a.clave - b.clave);

  const delRango = cadenas.flatMap((c) => c.filas).filter(enRango);
  const porGravedad = Object.fromEntries(
    GRAVEDADES.map((g) => [g, delRango.filter((n) => n.gravedad === g).length]),
  ) as Record<Gravedad, number>;

  return {
    total: delRango.length,
    correcciones: delRango.filter((n) => n.corrigeA !== null).length,
    porGravedad,
    cadenas: cadenas.map((c) => c.cadena),
    sinActividad: cadenas.length === 0,
  };
}

/** Arma el modelo del reporte. `ahora` fija la hora de generacion y el estado efectivo. */
export function armarReporte(d: DatosReporte, ahora: Date): ModeloReporte {
  const turnos = turnosDe(d);
  const rondas = rondasDe(d, ahora);
  const novedades = novedadesDe(d);
  const nombreVisible = d.marca.nombreVisible?.trim();
  const color = d.marca.colorPrimario;
  return {
    encabezado: {
      empresa: nombreVisible ? nombreVisible : d.empresa.nombre,
      color: color && HEX.test(color) ? color.toLowerCase() : COLOR_POR_DEFECTO,
      objetivo: d.objetivo.nombre,
      direccion: d.objetivo.direccion,
      desde: d.desde,
      hasta: d.hasta,
      generadoEn: ahora.toISOString(),
      tz: d.empresa.tz,
    },
    fichajes: { turnos, sinActividad: turnos.length === 0 },
    rondas,
    novedades,
    sinActividad:
      turnos.length === 0 && rondas.sinActividad && novedades.sinActividad,
  };
}
