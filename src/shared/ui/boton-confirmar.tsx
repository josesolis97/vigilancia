"use client";

import { Loader2 } from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/shared/ui/alert-dialog";
import { Button } from "@/shared/ui/button";

type Props = {
  /** Server action ya enlazada (bind) o cualquier funcion asincrona. */
  accion: () => Promise<void>;
  titulo: string;
  descripcion: string;
  etiquetaConfirmar: string;
  mensajeExito: string;
  destructivo?: boolean;
  variante?: "outline" | "ghost" | "secondary" | "destructive" | "default";
  tamano?: "default" | "sm" | "xs";
  className?: string;
  children: ReactNode;
};

/** Boton que pide confirmacion en un dialogo accesible antes de ejecutar. */
export function BotonConfirmar({
  accion,
  titulo,
  descripcion,
  etiquetaConfirmar,
  mensajeExito,
  destructivo = true,
  variante = "outline",
  tamano = "sm",
  className,
  children,
}: Props) {
  const [abierto, setAbierto] = useState(false);
  const [pendiente, iniciar] = useTransition();

  function confirmar() {
    iniciar(async () => {
      try {
        await accion();
        toast.success(mensajeExito);
      } catch {
        toast.error("No se pudo completar la acción. Intentá de nuevo.");
      }
      setAbierto(false);
    });
  }

  return (
    <AlertDialog open={abierto} onOpenChange={setAbierto}>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant={variante}
          size={tamano}
          className={className}
        >
          {children}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{titulo}</AlertDialogTitle>
          <AlertDialogDescription>{descripcion}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pendiente}>Cancelar</AlertDialogCancel>
          <Button
            type="button"
            variant={destructivo ? "destructive" : "default"}
            disabled={pendiente}
            onClick={confirmar}
          >
            {pendiente && <Loader2 className="size-4 animate-spin" />}
            {etiquetaConfirmar}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
