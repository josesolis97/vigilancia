"use client";

import {
  ChevronDown,
  CircleCheck,
  CloudOff,
  Loader2,
  RefreshCw,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";

import { buscarPuntoPorToken } from "../application/cache-offline";
import {
  etiquetaItem,
  resumenTexto,
  textoErrorCola,
} from "../domain/textos-cola";
import { useCola } from "./contexto-cola";

/**
 * Estado de la sincronizacion (R6.6): online/offline, pendientes, errores y la accion manual
 * "Sincronizar". Solo aparece cuando hay algo que decir.
 */
export function EstadoSync() {
  const { cola, estado, inicio } = useCola();
  const [abierto, setAbierto] = useState(false);
  const [recienOk, setRecienOk] = useState(false);
  const habiaTrabajo = useRef(false);
  const { pendientes, errores } = estado.resumen;

  useEffect(() => {
    if (pendientes + errores > 0) {
      habiaTrabajo.current = true;
      return;
    }
    if (!habiaTrabajo.current || estado.sincronizando || !estado.online) return;
    habiaTrabajo.current = false;
    // Confirmacion transitoria de que todo llego al servidor.
    const mostrar = setTimeout(() => setRecienOk(true), 0);
    const ocultar = setTimeout(() => setRecienOk(false), 4000);
    return () => {
      clearTimeout(mostrar);
      clearTimeout(ocultar);
    };
  }, [pendientes, errores, estado.sincronizando, estado.online]);

  const hayAlgo =
    !estado.online || pendientes + errores > 0 || estado.sincronizando;
  if (!hayAlgo && !recienOk) return null;

  const tono = !estado.online
    ? "alerta"
    : errores > 0
      ? "peligro"
      : recienOk && !estado.sincronizando && pendientes === 0
        ? "ok"
        : "info";
  const Icono = !estado.online
    ? CloudOff
    : estado.sincronizando
      ? Loader2
      : errores > 0
        ? TriangleAlert
        : CircleCheck;
  const texto = hayAlgo ? resumenTexto(estado) : "Todo sincronizado";

  return (
    <section
      aria-label="Sincronización"
      className={cn(
        "-mx-4 -mt-5 mb-4 border-b px-4 py-2",
        tono === "alerta" && "border-advertencia/40 bg-advertencia-suave",
        tono === "peligro" && "border-peligro/40 bg-peligro-suave",
        tono === "info" && "border-info/30 bg-info-suave",
        tono === "ok" && "border-exito/40 bg-exito-suave",
      )}
    >
      <div className="flex items-center gap-2">
        <Icono
          aria-hidden="true"
          className={cn(
            "size-5 shrink-0",
            estado.sincronizando && "animate-spin",
            tono === "alerta" && "text-advertencia",
            tono === "peligro" && "text-peligro",
            tono === "info" && "text-info",
            tono === "ok" && "text-exito",
          )}
        />
        <p
          role="status"
          className="min-w-0 flex-1 text-sm leading-tight font-medium"
        >
          {texto}
        </p>
        {(pendientes + errores > 0 || !estado.online) && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!estado.online || estado.sincronizando || !cola}
            onClick={() => void cola?.sincronizar()}
          >
            <RefreshCw /> Sincronizar
          </Button>
        )}
        {pendientes + errores > 0 && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-expanded={abierto}
            onClick={() => setAbierto((a) => !a)}
          >
            Detalle
            <ChevronDown className={cn(abierto && "rotate-180")} />
          </Button>
        )}
      </div>
      {abierto && (
        <ul className="mt-2 space-y-2">
          {estado.items.map((i) => {
            const punto =
              i.tipo === "escaneo" && inicio
                ? buscarPuntoPorToken(inicio.puntos, i.payload.qrToken)
                : undefined;
            return (
              <li
                key={i.id}
                className="bg-background/70 space-y-1 rounded-lg border p-2 text-sm"
              >
                <p className="font-semibold">
                  {etiquetaItem(i, punto?.nombre)}
                </p>
                {i.estado === "error" ? (
                  <>
                    <p className="text-peligro">
                      {textoErrorCola(i.errorMotivo)}
                    </p>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void cola?.reintentar(i.id)}
                      >
                        Reintentar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => void cola?.descartar(i.id)}
                      >
                        Descartar
                      </Button>
                    </div>
                  </>
                ) : (
                  <p className="text-muted-foreground">
                    {i.intentos > 0
                      ? `Pendiente · ${i.intentos} ${i.intentos === 1 ? "intento" : "intentos"}`
                      : "Pendiente de enviar"}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
