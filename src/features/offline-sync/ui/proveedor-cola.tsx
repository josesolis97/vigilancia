"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { generarRondasDelObjetivo } from "@/features/fichaje/application/acciones";
import { etiquetaMotivo } from "@/features/rondas/domain/motivos";
import type { MotivoInvalido } from "@/features/rondas/domain/validar-escaneo";
import { crearClienteNavegador } from "@/shared/supabase/navegador";

import {
  guardarSesion,
  leerInicio,
  leerSesion,
  type InicioOffline,
  type SesionOffline,
} from "../application/cache-offline";
import { crearColaCliente, type EstadoCola } from "../application/cola-cliente";
import {
  crearCandadoWebLocks,
  type Transporte,
} from "../application/procesador";
import { abrirAlmacen } from "../infrastructure/almacen-idb";
import {
  registrarServiceWorker,
  solicitarPersistencia,
} from "../infrastructure/pwa";
import {
  crearTransporteSupabase,
  type ClienteTransporte,
} from "../infrastructure/transporte-supabase";
import { ContextoCola, ESTADO_VACIO, type ValorCola } from "./contexto-cola";

type Props = {
  children: ReactNode;
  /** Sesion conocida (online): se guarda para el shell offline. */
  sesion?: SesionOffline | null;
  /** Inyectable para tests/e2e. */
  transporte?: Transporte;
};

/**
 * Abre IndexedDB, arma la cola, registra los disparadores de sincronizacion (online,
 * visibilitychange, intervalo), pide persistencia del storage y registra el service worker.
 */
export function ProveedorCola({ children, sesion = null, transporte }: Props) {
  const router = useRouter();
  const [valor, setValor] = useState<ValorCola>({
    cola: null,
    estado: ESTADO_VACIO,
    cargada: false,
    sesion,
    inicio: null,
  });
  const huboAck = useRef(false);
  const sesionRef = useRef(sesion);
  useEffect(() => {
    sesionRef.current = sesion;
  });

  useEffect(() => {
    let vivo = true;
    let parar: (() => void) | undefined;
    let desuscribir: (() => void) | undefined;
    let cerrar: (() => void) | undefined;

    void (async () => {
      const almacen = await abrirAlmacen();
      if (!vivo) return almacen.cerrar();
      cerrar = () => almacen.cerrar();
      if (sesionRef.current) await guardarSesion(almacen, sesionRef.current);
      // Sin sesion del servidor (shell offline): la ultima que se guardo con conexion.
      const sesionCache =
        sesionRef.current ?? (await leerSesion(almacen))?.datos ?? null;
      const cacheInicio = await leerInicio(almacen);
      const cola = crearColaCliente({
        almacen,
        transporte:
          transporte ??
          crearTransporteSupabase(
            crearClienteNavegador() as unknown as ClienteTransporte,
          ),
        candado: crearCandadoWebLocks("vigilancia-cola"),
        alConfirmar: (item, resultado) => {
          huboAck.current = true;
          if (item.tipo === "fichaje" && item.payload.tipo === "ingreso") {
            void generarRondasDelObjetivo(item.payload.objetivoId).catch(
              () => undefined,
            );
          }
          const fila = resultado as {
            valido?: boolean;
            motivos?: string[];
          } | null;
          if (item.tipo === "escaneo" && fila && fila.valido === false) {
            const motivos = (fila.motivos ?? [])
              .map((m) => etiquetaMotivo(m as MotivoInvalido))
              .join(", ");
            toast.warning("Un escaneo guardado sin conexión no fue válido", {
              description: motivos || undefined,
            });
          }
        },
      });
      const base = {
        cola,
        cargada: true,
        sesion: sesionCache,
        inicio: (cacheInicio?.datos ?? null) as InicioOffline | null,
      };
      const publicar = (estado: EstadoCola) => {
        setValor((v) => ({ ...v, ...base, estado }));
        // Los datos del servidor (libro, rondas) cambian al sincronizar: se refrescan.
        if (!estado.sincronizando && huboAck.current) {
          huboAck.current = false;
          router.refresh();
        }
      };
      // La cola ya leida: los derivados (turno local, puntos en cola) dependen de ella.
      await cola.cargar();
      if (!vivo) return;
      desuscribir = cola.suscribir(publicar);
      parar = cola.iniciar();
      publicar(cola.estado());
      void solicitarPersistencia();
      void registrarServiceWorker();
    })();

    return () => {
      vivo = false;
      desuscribir?.();
      parar?.();
      cerrar?.();
    };
    // Se abre una sola vez por montaje: router/transporte son estables.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <ContextoCola.Provider value={valor}>{children}</ContextoCola.Provider>
  );
}
