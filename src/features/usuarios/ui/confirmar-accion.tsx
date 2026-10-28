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

type Resultado = { ok: true } | { ok: false; mensaje: string };

type Props<R extends Resultado> = {
  titulo: string;
  descripcion: string;
  etiquetaConfirmar: string;
  mensajeExito: string;
  destructivo?: boolean;
  ejecutar: () => Promise<R>;
  alExito?: (resultado: Extract<R, { ok: true }>) => void;
  children: ReactNode;
};

/** Boton con confirmacion que muestra el motivo real cuando la accion es rechazada. */
export function ConfirmarAccion<R extends Resultado>({
  titulo,
  descripcion,
  etiquetaConfirmar,
  mensajeExito,
  destructivo = false,
  ejecutar,
  alExito,
  children,
}: Props<R>) {
  const [abierto, setAbierto] = useState(false);
  const [pendiente, iniciar] = useTransition();

  function confirmar() {
    iniciar(async () => {
      try {
        const r = await ejecutar();
        if (r.ok) {
          if (!alExito) toast.success(mensajeExito);
          alExito?.(r as Extract<R, { ok: true }>);
        } else {
          toast.error(r.mensaje);
        }
      } catch {
        toast.error("No se pudo completar la acción. Intentá de nuevo.");
      }
      setAbierto(false);
    });
  }

  return (
    <AlertDialog open={abierto} onOpenChange={setAbierto}>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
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
