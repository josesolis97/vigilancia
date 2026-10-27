import type { MotivoInvalido } from "./validar-escaneo";

export type PuntoDetalle = { id: string; nombre: string; orden: number };

export type EscaneoDetalle = {
  id: string;
  puntoId: string | null;
  tokenLeido: string;
  guardiaNombre: string;
  dispositivoEn: string;
  servidorEn: string;
  /** null si el escaneo se hizo sin GPS. */
  precisionM: number | null;
  distanciaM: number | null;
  /** De donde salio la ubicacion; ausente = `actual`. */
  origenUbicacion?: "actual" | "previa" | "sin_gps";
  /** Hora de la ubicacion `previa`. */
  ubicacionEn?: string | null;
  valido: boolean;
  motivos: MotivoInvalido[];
  relojSospechoso: boolean;
};

export type EscaneoConTardanza = EscaneoDetalle & {
  /** El servidor lo registro despues del cierre de la ventana (sync offline tardia). */
  llegoTarde: boolean;
};

export type FilaPunto = {
  punto: PuntoDetalle;
  estado: "escaneado" | "pendiente";
  escaneos: EscaneoConTardanza[];
};

export type DetalleEjecucion = {
  filas: FilaPunto[];
  /** Escaneos sin punto conocido o de un punto que no esta en el snapshot. */
  sueltos: EscaneoConTardanza[];
  resumen: {
    puntosTotales: number;
    puntosEscaneados: number;
    validos: number;
    invalidos: number;
  };
};

/** Une el snapshot de la ejecucion con sus escaneos para la vista del supervisor. */
export function construirDetalle(
  puntos: PuntoDetalle[],
  escaneos: EscaneoDetalle[],
  ventanaFin: string,
): DetalleEjecucion {
  const fin = new Date(ventanaFin).getTime();
  const ordenados = [...escaneos]
    .sort(
      (a, b) =>
        new Date(a.servidorEn).getTime() - new Date(b.servidorEn).getTime(),
    )
    .map((e) => ({
      ...e,
      llegoTarde: new Date(e.servidorEn).getTime() > fin,
    }));
  const conocidos = new Set(puntos.map((p) => p.id));
  const filas = [...puntos]
    .sort((a, b) => a.orden - b.orden)
    .map((punto): FilaPunto => {
      const delPunto = ordenados.filter((e) => e.puntoId === punto.id);
      return {
        punto,
        estado: delPunto.some((e) => e.valido) ? "escaneado" : "pendiente",
        escaneos: delPunto,
      };
    });
  return {
    filas,
    sueltos: ordenados.filter((e) => !e.puntoId || !conocidos.has(e.puntoId)),
    resumen: {
      puntosTotales: puntos.length,
      puntosEscaneados: filas.filter((f) => f.estado === "escaneado").length,
      validos: escaneos.filter((e) => e.valido).length,
      invalidos: escaneos.filter((e) => !e.valido).length,
    },
  };
}
