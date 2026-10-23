import type {
  ObjetivoAsignado,
  TurnoActual,
} from "@/features/fichaje/application/consultas";
import type { TipoElegible } from "@/features/novedades/application/consultas";
import type { RondaGuardia } from "@/features/rondas/application/consultas-guardia";

import type { Almacen } from "../infrastructure/almacen-idb";

/**
 * Lo que el guardia necesita para trabajar sin red (design: objetivos, puntos con token,
 * ejecuciones, tipos, turno). Se refresca cada vez que la pantalla de inicio se renderiza
 * con conexion. Los tokens de los puntos ya los puede leer el guardia por RLS: el cache no
 * agrega exposicion.
 */
export type PuntoOffline = {
  id: string;
  nombre: string;
  qrToken: string;
  objetivoId: string;
  radioM: number;
};

export type RondasDeObjetivo = {
  objetivoNombre: string;
  tz: string;
  rondas: RondaGuardia[];
};

export type InicioOffline = {
  /** ISO del servidor al armar los datos. */
  generadoEn: string;
  objetivos: ObjetivoAsignado[];
  turno: TurnoActual | null;
  precisionMaxM: number;
  rondasPorObjetivo: Record<string, RondasDeObjetivo>;
  tiposNovedad: TipoElegible[];
  puntos: PuntoOffline[];
};

export type SesionOffline = {
  nombre: string;
  empresaNombre: string;
  empresaId: string;
  userId: string;
  logoUrl: string | null;
};

const CLAVE_INICIO = "inicio";
const CLAVE_SESION = "sesion";

export const guardarInicio = (a: Almacen, datos: InicioOffline) =>
  a.escribirCache(CLAVE_INICIO, datos);

export async function leerInicio(a: Almacen) {
  const c = await a.leerCache<InicioOffline>(CLAVE_INICIO);
  return c ? { datos: c.valor, guardadoEn: c.guardadoEn } : undefined;
}

export const guardarSesion = (a: Almacen, datos: SesionOffline) =>
  a.escribirCache(CLAVE_SESION, datos);

export async function leerSesion(a: Almacen) {
  const c = await a.leerCache<SesionOffline>(CLAVE_SESION);
  return c ? { datos: c.valor, guardadoEn: c.guardadoEn } : undefined;
}

/** Ronda del cache por id (de cualquier objetivo asignado). */
export function rondaDeCache(
  inicio: InicioOffline,
  id: string,
): { ronda: RondaGuardia; tz: string } | undefined {
  for (const grupo of Object.values(inicio.rondasPorObjetivo)) {
    const ronda = grupo.rondas.find((r) => r.id === id);
    if (ronda) return { ronda, tz: grupo.tz };
  }
  return undefined;
}

export function buscarPuntoPorToken(
  puntos: PuntoOffline[],
  token: string,
): PuntoOffline | undefined {
  return puntos.find((p) => p.qrToken === token);
}
