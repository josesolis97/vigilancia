"use client";

import { Megaphone } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { RondasGuardia } from "@/features/rondas/ui/rondas-guardia";
import { buttonVariants } from "@/shared/ui/button";

import {
  guardarInicio,
  type InicioOffline,
} from "../application/cache-offline";
import { abrirAlmacen } from "../infrastructure/almacen-idb";
import { useCola } from "./contexto-cola";
import { FichajeConCola } from "./pantallas-con-cola";

/**
 * Pantalla de inicio del guardia (fichaje + rondas de hoy + acceso a novedades). La alimentan
 * los datos del servidor (online) o el cache de IndexedDB (shell offline): es la misma UI.
 * Cuando hay conexion, guarda los datos para la proxima vez que se quede sin senal.
 */
export function InicioGuardia({
  datos,
  guardarCache = true,
}: {
  datos: InicioOffline;
  guardarCache?: boolean;
}) {
  // Instante fijo por montaje: define que ronda esta "abierta ahora".
  const [ahora] = useState(() => new Date().toISOString());
  // El cache es del usuario de la sesion: sin usuario conocido no se guarda nada.
  const usuarioId = useCola().sesion?.userId;

  useEffect(() => {
    if (!guardarCache || !usuarioId) return;
    let vivo = true;
    void (async () => {
      const almacen = await abrirAlmacen({ usuarioId });
      try {
        if (vivo) await guardarInicio(almacen, datos);
      } finally {
        almacen.cerrar();
      }
    })();
    return () => {
      vivo = false;
    };
  }, [datos, guardarCache, usuarioId]);

  return (
    <FichajeConCola
      objetivos={datos.objetivos}
      turnoInicial={datos.turno}
      precisionMaxM={datos.precisionMaxM}
      novedades={
        <Link
          href="/guardia/novedades"
          className={buttonVariants({ variant: "outline", size: "touch" })}
        >
          <Megaphone /> Novedades
        </Link>
      }
      rondas={(turno) => {
        const grupo = datos.rondasPorObjetivo[turno.objetivoId];
        if (!grupo) return null;
        return (
          <section aria-labelledby="rondas-hoy" className="space-y-3">
            <div>
              <h2 id="rondas-hoy" className="text-xl font-bold">
                Rondas de hoy
              </h2>
              <p className="text-muted-foreground text-sm">
                {grupo.objetivoNombre}
              </p>
            </div>
            <RondasGuardia rondas={grupo.rondas} ahora={ahora} tz={grupo.tz} />
          </section>
        );
      }}
    />
  );
}
