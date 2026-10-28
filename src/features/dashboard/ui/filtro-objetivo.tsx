"use client";

import { useId } from "react";

import { Label } from "@/shared/ui/label";
import { SelectNativo } from "@/shared/ui/select-nativo";

export type OpcionObjetivo = { id: string; nombre: string };

/** Filtro del panel por objetivo (R7.3). Presentacional: el contenedor decide que hacer. */
export function FiltroObjetivo({
  objetivos,
  valor,
  alCambiar,
}: {
  objetivos: readonly OpcionObjetivo[];
  valor: string | null;
  alCambiar: (objetivoId: string | null) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-3">
      <Label htmlFor={id} className="shrink-0">
        Objetivo
      </Label>
      <SelectNativo
        id={id}
        value={valor ?? ""}
        onChange={(e) => alCambiar(e.target.value || null)}
        className="min-w-52"
      >
        <option value="">Todos los objetivos</option>
        {objetivos.map((o) => (
          <option key={o.id} value={o.id}>
            {o.nombre}
          </option>
        ))}
      </SelectNativo>
    </div>
  );
}
