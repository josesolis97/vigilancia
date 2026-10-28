import { CalendarClock, ChevronRight } from "lucide-react";
import Link from "next/link";

import { cn } from "@/shared/lib/utils";
import { formatearHora } from "@/shared/tiempo/formato";
import { EmptyState } from "@/shared/ui/empty-state";
import { StatusBadge } from "@/shared/ui/status-badge";

import type { RondaGuardia } from "../application/consultas-guardia";
import { etiquetaEstado } from "../domain/plan";

export function BarraProgreso({
  hechos,
  total,
  className,
}: {
  hechos: number;
  total: number;
  className?: string;
}) {
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={hechos}
      aria-label="Puntos escaneados"
      className={cn("bg-muted h-2.5 overflow-hidden rounded-full", className)}
    >
      <div
        className="bg-primary h-full rounded-full transition-all"
        style={{ width: total === 0 ? "0%" : `${(hechos / total) * 100}%` }}
      />
    </div>
  );
}

export function estaAbierta(r: RondaGuardia, ahora: string): boolean {
  if (r.estado !== "pendiente" && r.estado !== "en_curso") return false;
  const t = new Date(ahora).getTime();
  return (
    t >= new Date(r.programadaInicio).getTime() &&
    t <= new Date(r.ventanaFin).getTime()
  );
}

export function RondasGuardia({
  rondas,
  ahora,
  tz,
}: {
  rondas: RondaGuardia[];
  /** ISO del instante actual (lo fija el servidor). */
  ahora: string;
  tz?: string;
}) {
  if (rondas.length === 0) {
    return (
      <EmptyState
        icono={CalendarClock}
        titulo="No hay rondas para hoy"
        descripcion="Las rondas se generan según el plan del objetivo. Volvé a mirar más tarde."
      />
    );
  }
  return (
    <ul className="space-y-3">
      {rondas.map((r) => {
        const hechos = r.puntos.filter((p) => p.escaneado).length;
        const estado = etiquetaEstado(r.estado);
        const abierta = estaAbierta(r, ahora);
        return (
          <li key={r.id}>
            <Link
              href={`/guardia/rondas/${r.id}`}
              className={cn(
                "bg-card focus-visible:ring-ring/50 flex min-h-20 items-center gap-3 rounded-xl border-2 p-4 outline-none focus-visible:ring-[3px]",
                abierta ? "border-primary" : "border-border",
              )}
            >
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-baseline gap-3">
                  <span className="font-mono text-2xl leading-none font-bold tabular-nums">
                    {formatearHora(r.programadaInicio, tz)}
                  </span>
                  <span className="truncate text-base font-semibold">
                    {r.planNombre}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <StatusBadge tono={estado.tono}>{estado.texto}</StatusBadge>
                  {abierta && (
                    <StatusBadge tono="info">Abierta ahora</StatusBadge>
                  )}
                  {r.sincronizadaTarde && (
                    <StatusBadge tono="info">Sincronizada tarde</StatusBadge>
                  )}
                </div>
                <BarraProgreso hechos={hechos} total={r.puntos.length} />
                <p className="text-muted-foreground flex justify-between text-sm">
                  <span>
                    {hechos} de {r.puntos.length} puntos
                  </span>
                  <span>Hasta las {formatearHora(r.ventanaFin, tz)}</span>
                </p>
              </div>
              <ChevronRight
                className="text-muted-foreground size-6 shrink-0"
                aria-hidden="true"
              />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
