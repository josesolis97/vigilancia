import { SUPABASE_URL } from "@/shared/supabase/entorno";

import { abrirAlmacen } from "../infrastructure/almacen-idb";
import {
  nombreCookieSesion,
  usuarioDeCookies,
} from "../infrastructure/usuario-actual";
import {
  leerInicio,
  leerSesion,
  type InicioOffline,
  type SesionOffline,
} from "./cache-offline";

export type DatosOffline = {
  usuarioId: string | null;
  inicio: InicioOffline | null;
  sesion: SesionOffline | null;
};

/**
 * Lo que el shell offline puede mostrar: el cache DEL USUARIO que tiene sesion en este
 * navegador (cookies de Supabase, sin red). Sin sesion o sin cache propio no se muestra nada;
 * jamas el cache de otra persona que haya usado antes el dispositivo.
 */
export async function cargarDatosOffline(
  cookies: string,
  opciones: { nombre?: string } = {},
): Promise<DatosOffline> {
  const usuarioId = usuarioDeCookies(cookies, nombreCookieSesion(SUPABASE_URL));
  if (!usuarioId) return { usuarioId: null, inicio: null, sesion: null };
  const almacen = await abrirAlmacen({ nombre: opciones.nombre, usuarioId });
  try {
    const [inicio, sesion] = await Promise.all([
      leerInicio(almacen),
      leerSesion(almacen),
    ]);
    return {
      usuarioId,
      inicio: inicio?.datos ?? null,
      sesion: sesion?.datos ?? null,
    };
  } finally {
    almacen.cerrar();
  }
}
