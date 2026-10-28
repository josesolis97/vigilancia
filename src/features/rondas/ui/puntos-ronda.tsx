import { CircleCheck, Clock } from "lucide-react";

import { cn } from "@/shared/lib/utils";
import { StatusBadge } from "@/shared/ui/status-badge";

import type { PuntoRondaGuardia } from "../application/consultas-guardia";

export function siguientePunto(
  puntos: PuntoRondaGuardia[],
): PuntoRondaGuardia | null {
  const pendientes = puntos.filter((p) => !p.escaneado);
  if (pendientes.length === 0) return null;
  return pendientes.reduce((a, b) => (b.orden < a.orden ? b : a));
}

export function PuntosRonda({
  puntos,
  ordenObligatorio,
}: {
  puntos: PuntoRondaGuardia[];
  ordenObligatorio: boolean;
}) {
  const siguiente = ordenObligatorio ? siguientePunto(puntos) : null;
  return (
    <div className="space-y-2">
      <p className="text-muted-foreground text-sm">
        {ordenObligatorio
          ? "Escaneá los puntos en este orden."
          : "Podés escanear los puntos en cualquier orden."}
      </p>
      <ul className="space-y-2">
        {puntos.map((p) => (
          <li
            key={p.id}
            className={cn(
              "flex min-h-14 items-center gap-3 rounded-xl border-2 px-4 py-2",
              p.escaneado
                ? "border-exito/40 bg-exito-suave"
                : p.enCola
                  ? "border-info/40 bg-info-suave"
                  : siguiente?.id === p.id
                    ? "border-primary bg-card"
                    : "bg-card border-border",
            )}
          >
            {p.escaneado ? (
              <CircleCheck
                className="text-exito size-7 shrink-0"
                aria-hidden="true"
              />
            ) : p.enCola ? (
              <Clock className="text-info size-7 shrink-0" aria-hidden="true" />
            ) : (
              <span
                aria-hidden="true"
                className="bg-muted text-muted-foreground flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums"
              >
                {p.orden}
              </span>
            )}
            <span className="min-w-0 flex-1 text-base leading-tight font-semibold break-words">
              {p.nombre}
            </span>
            <span className="flex shrink-0 gap-1.5">
              {siguiente?.id === p.id && (
                <StatusBadge tono="info">Siguiente</StatusBadge>
              )}
              {p.enCola && !p.escaneado && (
                <StatusBadge tono="info">Pendiente de enviar</StatusBadge>
              )}
              {!p.enCola && (p.escaneado || siguiente?.id !== p.id) && (
                <StatusBadge tono={p.escaneado ? "ok" : "neutro"}>
                  {p.escaneado ? "Escaneado" : "Pendiente"}
                </StatusBadge>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
