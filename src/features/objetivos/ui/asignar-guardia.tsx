"use client";

import { Loader2, UserPlus } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/shared/ui/button";
import { SelectNativo } from "@/shared/ui/select-nativo";

type Props = {
  disponibles: { id: string; nombre: string }[];
  /** Server action `asignarGuardia` ya enlazada al objetivo. */
  asignar: (datos: FormData) => Promise<void>;
};

export function AsignarGuardia({ disponibles, asignar }: Props) {
  const [pendiente, iniciar] = useTransition();
  return (
    <form
      action={(datos) =>
        iniciar(async () => {
          try {
            await asignar(datos);
            toast.success("Guardia asignado.");
          } catch {
            toast.error("No se pudo asignar el guardia.");
          }
        })
      }
      className="flex flex-col gap-2 sm:flex-row"
    >
      <SelectNativo
        name="guardia_id"
        aria-label="Guardia a asignar"
        className="sm:max-w-xs"
      >
        {disponibles.map((g) => (
          <option key={g.id} value={g.id}>
            {g.nombre}
          </option>
        ))}
      </SelectNativo>
      <Button type="submit" disabled={pendiente}>
        {pendiente ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <UserPlus className="size-4" />
        )}
        Asignar
      </Button>
    </form>
  );
}
