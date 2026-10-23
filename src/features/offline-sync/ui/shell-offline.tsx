"use client";

import { useEffect, useState } from "react";

import { GuardiaShell } from "@/shared/shell/guardia-shell";
import { Skeleton } from "@/shared/ui/skeleton";

import {
  leerInicio,
  leerSesion,
  type InicioOffline,
  type SesionOffline,
} from "../application/cache-offline";
import { abrirAlmacen } from "../infrastructure/almacen-idb";
import { EstadoSync } from "./estado-sync";
import { ProveedorCola } from "./proveedor-cola";
import { VistaOffline } from "./vista-offline";

type Cargado = {
  pathname: string;
  inicio: InicioOffline | null;
  sesion: SesionOffline | null;
};

/**
 * Documento que el service worker entrega cuando una pantalla de /guardia o /q no se puede
 * pedir al servidor. Lee de IndexedDB lo que se guardo con conexion y arma la pantalla segun
 * la URL del navegador (que conserva la ruta original). No depende de ninguna sesion del
 * servidor: la cola se sincroniza cuando vuelve la red.
 */
export function ShellOffline() {
  const [cargado, setCargado] = useState<Cargado | null>(null);

  useEffect(() => {
    let vivo = true;
    void (async () => {
      const almacen = await abrirAlmacen();
      try {
        const [inicio, sesion] = await Promise.all([
          leerInicio(almacen),
          leerSesion(almacen),
        ]);
        if (vivo) {
          setCargado({
            pathname: window.location.pathname,
            inicio: inicio?.datos ?? null,
            sesion: sesion?.datos ?? null,
          });
        }
      } finally {
        almacen.cerrar();
      }
    })();
    return () => {
      vivo = false;
    };
  }, []);

  if (!cargado) {
    return (
      <div className="mx-auto max-w-md space-y-4 p-4" aria-busy="true">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  return (
    <ProveedorCola>
      <GuardiaShell
        nombre={cargado.sesion?.nombre ?? "Guardia"}
        empresaNombre={cargado.sesion?.empresaNombre ?? "Vigilancia"}
        logoUrl={cargado.sesion?.logoUrl ?? null}
        // Cerrar sesion necesita el servidor: sin conexion no hace nada.
        cerrarSesion={async () => {}}
        estadoSync={<EstadoSync />}
      >
        <VistaOffline pathname={cargado.pathname} inicio={cargado.inicio} />
      </GuardiaShell>
    </ProveedorCola>
  );
}
