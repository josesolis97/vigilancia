"use client";

import { createContext, useContext } from "react";

import type {
  InicioOffline,
  SesionOffline,
} from "../application/cache-offline";
import type { ColaCliente, EstadoCola } from "../application/cola-cliente";

export type ValorCola = {
  /** null hasta que IndexedDB abre (y siempre en el servidor). */
  cola: ColaCliente | null;
  estado: EstadoCola;
  /** La cola ya se leyo de IndexedDB: los derivados (turno local) son confiables. */
  cargada: boolean;
  sesion: SesionOffline | null;
  /** Cache de inicio (puntos por token, etc.) si ya hubo una visita con conexion. */
  inicio: InicioOffline | null;
};

export const ESTADO_VACIO: EstadoCola = {
  items: [],
  resumen: { pendientes: 0, errores: 0, total: 0, proximoIntento: null },
  online: true,
  sincronizando: false,
  ultimaSync: null,
};

export const ContextoCola = createContext<ValorCola>({
  cola: null,
  estado: ESTADO_VACIO,
  cargada: false,
  sesion: null,
  inicio: null,
});

export const useCola = () => useContext(ContextoCola);
