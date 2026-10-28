import { CircleCheck, LogOut, MapPinned, Settings } from "lucide-react";
import type { CSSProperties } from "react";

import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Logo } from "@/shared/ui/logo";
import { StatusBadge } from "@/shared/ui/status-badge";

import { variablesDeMarca } from "../domain/tema";

type Props = {
  nombre: string;
  logoUrl: string | null;
  colorPrimario: string | null;
  colorAcento: string | null;
  modo: "claro" | "oscuro";
};

/**
 * Maqueta fiel de panel + boton del guardia con la marca aplicada. Usa las mismas
 * variables que se inyectan en runtime (variablesDeMarca), acotadas a este bloque.
 */
export function VistaPreviaMarca({
  nombre,
  logoUrl,
  colorPrimario,
  colorAcento,
  modo,
}: Props) {
  const variables = variablesDeMarca({
    nombreVisible: nombre,
    logoPath: null,
    colorPrimario,
    colorAcento,
  })[modo === "claro" ? "claro" : "oscuro"];
  return (
    <div
      data-testid="vista-previa"
      style={variables as CSSProperties}
      className={cn(
        "bg-background text-foreground overflow-hidden rounded-xl border",
        modo === "oscuro" && "dark",
      )}
    >
      <div className="grid grid-cols-[9.5rem_1fr]">
        <div className="bg-sidebar border-sidebar-border space-y-3 border-r p-3">
          <Logo nombre={nombre} logoUrl={logoUrl} compacto />
          <ul className="space-y-1 text-xs font-medium">
            <li className="bg-sidebar-primary text-sidebar-primary-foreground flex items-center gap-2 rounded-md px-2 py-1.5">
              <MapPinned className="size-3.5" /> Objetivos
            </li>
            <li className="text-sidebar-foreground/80 flex items-center gap-2 px-2 py-1.5">
              <Settings className="size-3.5" /> Configuración
            </li>
          </ul>
        </div>
        <div className="space-y-4 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" tabIndex={-1}>
              Confirmar
            </Button>
            <Button size="sm" variant="outline">
              Cancelar
            </Button>
            <StatusBadge tono="ok">Activo</StatusBadge>
          </div>
          <div className="bg-card space-y-3 rounded-lg border p-3">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <CircleCheck className="text-exito size-4" /> En turno
            </p>
            <button
              type="button"
              tabIndex={-1}
              className="bg-acento text-acento-foreground flex h-11 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold"
            >
              <LogOut className="size-4" /> Fichar egreso
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
