"use client";

import { Loader2 } from "lucide-react";
import { useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import { Button } from "@/shared/ui/button";

type Props = {
  accion: () => Promise<void>;
  mensajeExito: string;
  variante?: "outline" | "ghost" | "secondary" | "default";
  tamano?: "default" | "sm" | "xs";
  children: ReactNode;
};

/** Ejecuta una accion no destructiva y avisa el resultado con un toast. */
export function BotonAccion({
  accion,
  mensajeExito,
  variante = "outline",
  tamano = "sm",
  children,
}: Props) {
  const [pendiente, iniciar] = useTransition();
  return (
    <Button
      type="button"
      variant={variante}
      size={tamano}
      disabled={pendiente}
      onClick={() =>
        iniciar(async () => {
          try {
            await accion();
            toast.success(mensajeExito);
          } catch {
            toast.error("No se pudo completar la acción. Intentá de nuevo.");
          }
        })
      }
    >
      {pendiente && <Loader2 className="size-4 animate-spin" />}
      {children}
    </Button>
  );
}
