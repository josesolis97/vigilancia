import { formatearFechaHoraCompleta } from "@/shared/tiempo/formato";
import { StatusBadge } from "@/shared/ui/status-badge";

import type { VersionFichaje } from "../domain/panel";

const TIPO = { ingreso: "Ingreso", egreso: "Egreso" } as const;

/** Cadena de correcciones, del original a la version vigente (los hechos no se modifican). */
export function CadenaCorreccion({
  versiones,
  tz,
}: {
  versiones: VersionFichaje[];
  tz: string;
}) {
  return (
    <ol aria-label="Historial de correcciones" className="space-y-2.5">
      {versiones.map((v, i) => {
        const vigente = i === versiones.length - 1;
        return (
          <li
            key={v.id}
            className="border-border relative space-y-0.5 border-l-2 pl-3 text-xs"
          >
            <p className="flex flex-wrap items-center gap-1.5 font-medium">
              <span>{v.esOriginal ? "Original" : `Corrección ${i}`}</span>
              {vigente && <StatusBadge tono="info">Vigente</StatusBadge>}
            </p>
            <p>
              {TIPO[v.tipo]} · {formatearFechaHoraCompleta(v.instante, tz)}
            </p>
            <p className="text-muted-foreground">
              Registrado por {v.registradoPor ?? "—"} el{" "}
              {formatearFechaHoraCompleta(v.servidorEn, tz)}
            </p>
            {v.motivo && <p className="italic">Motivo: {v.motivo}</p>}
          </li>
        );
      })}
    </ol>
  );
}
