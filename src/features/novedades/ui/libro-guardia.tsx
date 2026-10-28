import { Camera, Megaphone } from "lucide-react";

import { formatearFechaHora } from "@/shared/tiempo/formato";
import { EmptyState } from "@/shared/ui/empty-state";
import { StatusBadge } from "@/shared/ui/status-badge";

import { fotosPendientes, type NovedadLibro } from "../domain/libro";
import { GravedadBadge } from "./gravedad-badge";

type Props = {
  novedades: NovedadLibro[];
  corregidas: Set<string>;
  tz: string;
};

/** Libro del puesto, pensado para el celular: tarjetas, de la mas reciente a la mas antigua. */
export function LibroGuardia({ novedades, corregidas, tz }: Props) {
  if (novedades.length === 0) {
    return (
      <EmptyState
        icono={Megaphone}
        titulo="Todavía no hay novedades"
        descripcion="Las novedades que se registren en este puesto van a aparecer acá."
      />
    );
  }
  return (
    <ul className="space-y-3">
      {novedades.map((n) => (
        <li key={n.id} className="bg-card space-y-2 rounded-xl border p-4">
          <div className="flex flex-wrap items-center gap-2">
            <GravedadBadge gravedad={n.gravedad} />
            {n.corrigeA && <StatusBadge tono="info">Corrección</StatusBadge>}
            {corregidas.has(n.id) && (
              <StatusBadge tono="alerta">Corregida</StatusBadge>
            )}
          </div>
          <p className="text-lg leading-snug font-semibold">{n.tipoNombre}</p>
          <p className="text-base whitespace-pre-line">{n.texto}</p>
          <p className="text-muted-foreground text-sm">
            {formatearFechaHora(n.servidorEn, tz)} hs · {n.guardiaNombre}
            {n.registradaPor ? ` · cargada por ${n.registradaPor}` : ""}
          </p>
          {fotosPendientes(n) > 0 ? (
            <p className="text-advertencia flex items-center gap-1.5 text-sm font-medium">
              <Camera className="size-4" aria-hidden="true" />
              {`Falta subir ${fotosPendientes(n)} ${fotosPendientes(n) === 1 ? "foto" : "fotos"}`}
            </p>
          ) : (
            n.adjuntosSubidos > 0 && (
              <p className="text-muted-foreground flex items-center gap-1.5 text-sm">
                <Camera className="size-4" aria-hidden="true" />
                {n.adjuntosSubidos} {n.adjuntosSubidos === 1 ? "foto" : "fotos"}
              </p>
            )
          )}
        </li>
      ))}
    </ul>
  );
}
