import { RefreshCw } from "lucide-react";

import { cn } from "@/shared/lib/utils";
import { formatearHora } from "@/shared/tiempo/formato";
import { Button } from "@/shared/ui/button";

import { INTERVALO_SONDEO_MS, type EstadoEnVivo } from "../application/en-vivo";

/**
 * Estado de la actualizacion del panel: "En vivo" con Realtime conectado; si no, el panel se
 * actualiza solo por sondeo cada 30 s (nunca queda desactualizado sin avisar).
 */
export function IndicadorEnVivo({
  estado,
  actualizadoEn,
  tz,
  hayError,
  actualizando,
  alActualizar,
}: {
  estado: EstadoEnVivo;
  actualizadoEn: string;
  tz: string;
  hayError: boolean;
  actualizando: boolean;
  alActualizar: () => void;
}) {
  const enVivo = estado === "en_vivo";
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="inline-flex items-center gap-2 font-medium">
        <span
          aria-hidden="true"
          className={cn(
            "size-2 rounded-full",
            enVivo
              ? "bg-exito motion-safe:animate-pulse"
              : "bg-muted-foreground/60",
          )}
        />
        {enVivo
          ? "En vivo"
          : `Se actualiza cada ${INTERVALO_SONDEO_MS / 1000} s`}
      </span>
      <span className="text-muted-foreground tabular-nums">
        Actualizado {formatearHora(actualizadoEn, tz)}
      </span>
      {hayError && (
        <span role="status" className="text-advertencia font-medium">
          No se pudo actualizar. Reintentando…
        </span>
      )}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={alActualizar}
        disabled={actualizando}
        aria-label="Actualizar ahora"
      >
        <RefreshCw className={cn(actualizando && "animate-spin")} />
        Actualizar
      </Button>
    </div>
  );
}
