"use client";

import { useEffect, useState } from "react";

import { GuardiaShell } from "@/shared/shell/guardia-shell";
import { Skeleton } from "@/shared/ui/skeleton";

import {
  cargarDatosOffline,
  type DatosOffline,
} from "../application/datos-offline";
import { EstadoSync } from "./estado-sync";
import { ProveedorCola } from "./proveedor-cola";
import { VistaOffline } from "./vista-offline";

type Cargado = DatosOffline & { pathname: string };

/**
 * Documento que el service worker entrega cuando una pantalla de /guardia o /q no se puede
 * pedir al servidor. Lee de IndexedDB lo que ESE usuario guardo con conexion (el usuario sale
 * de las cookies de sesion) y arma la pantalla segun la URL del navegador (que conserva la
 * ruta original). Sin sesion o sin cache propio no muestra datos de nadie. La cola se
 * sincroniza cuando vuelve la red.
 */
export function ShellOffline() {
  const [cargado, setCargado] = useState<Cargado | null>(null);

  useEffect(() => {
    let vivo = true;
    void (async () => {
      const datos = await cargarDatosOffline(document.cookie);
      if (vivo) setCargado({ ...datos, pathname: window.location.pathname });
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
    <ProveedorCola usuarioId={cargado.usuarioId}>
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
