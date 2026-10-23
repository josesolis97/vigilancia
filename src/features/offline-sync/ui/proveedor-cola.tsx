"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { generarRondasDelObjetivo } from "@/features/fichaje/application/acciones";
import { etiquetaMotivo } from "@/features/rondas/domain/motivos";
import type { MotivoInvalido } from "@/features/rondas/domain/validar-escaneo";
import { SUPABASE_URL } from "@/shared/supabase/entorno";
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
  nombreCookieSesion,
  usuarioDeCookies,
} from "../infrastructure/usuario-actual";
import {
  crearTransporteSupabase,
  type ClienteTransporte,
} from "../infrastructure/transporte-supabase";
import { ContextoCola, ESTADO_VACIO, type ValorCola } from "./contexto-cola";

type Props = {
  children: ReactNode;
  /** Sesion conocida (online): se guarda para el shell offline. */
  sesion?: SesionOffline | null;
  /**
   * Usuario de la sesion cuando no hay `sesion` del servidor (shell offline: sale de las
   * cookies). La cola, los blobs y el cache son de ESTE usuario y de nadie mas.
   */
  usuarioId?: string | null;
  /** Inyectable para tests/e2e. */
  transporte?: Transporte;
};

/**
 * Abre IndexedDB para el usuario de la sesion, arma la cola, registra los disparadores de
 * sincronizacion (online, visibilitychange, intervalo), pide persistencia del storage y
 * registra el service worker.
 */
export function ProveedorCola({
  children,
  sesion = null,
  usuarioId: usuarioIdOffline = null,
  transporte,
}: Props) {
  const usuarioId = sesion?.userId ?? usuarioIdOffline;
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
    if (!usuarioId) return;

    void (async () => {
      const almacen = await abrirAlmacen({ usuarioId });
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
        // Lo que se envia lo firma la sesion del navegador: tiene que ser la del dueno.
        sesionVigente: () =>
          usuarioDeCookies(
            document.cookie,
            nombreCookieSesion(SUPABASE_URL),
          ) === usuarioId,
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
    // Se abre una vez por usuario: router/transporte son estables.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usuarioId]);

  return (
    <ContextoCola.Provider value={valor}>{children}</ContextoCola.Provider>
  );
}
