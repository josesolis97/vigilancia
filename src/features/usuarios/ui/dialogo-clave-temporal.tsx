"use client";

import { Check, Copy, KeyRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";

type Props = {
  email: string;
  claveTemporal: string;
  titulo?: string;
  alCerrar: () => void;
};

/**
 * Muestra la clave temporal UNA sola vez (el servidor no la guarda). No se cierra al hacer clic
 * afuera para no perderla por accidente; el admin confirma con «Listo».
 */
export function DialogoClaveTemporal({
  email,
  claveTemporal,
  titulo = "Contraseña temporal",
  alCerrar,
}: Props) {
  const [copiada, setCopiada] = useState(false);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(claveTemporal);
      setCopiada(true);
    } catch {
      toast.error("No se pudo copiar. Seleccionala y copiala a mano.");
    }
  }

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && alCerrar()}>
      <DialogContent
        className="sm:max-w-md"
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader className="mb-2">
          <DialogTitle className="flex items-center gap-2">
            <KeyRound className="size-4" aria-hidden="true" /> {titulo}
          </DialogTitle>
          <DialogDescription>
            Esta contraseña se muestra una sola vez: no queda guardada en el
            sistema. Copiala y entregásela a la persona por un canal seguro. Al
            ingresar deberá cambiarla.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <p className="text-muted-foreground text-xs">Usuario</p>
            <p className="text-sm font-medium break-all">{email}</p>
          </div>
          <div className="space-y-1">
            <p className="text-muted-foreground text-xs">Contraseña</p>
            <code
              data-testid="clave-temporal"
              className="bg-muted block rounded-md border px-3 py-2.5 text-center font-mono text-lg tracking-wider select-all"
            >
              {claveTemporal}
            </code>
          </div>
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={copiar}>
              {copiada ? (
                <Check className="size-4" />
              ) : (
                <Copy className="size-4" />
              )}
              {copiada ? "Copiada" : "Copiar contraseña"}
            </Button>
            <Button type="button" onClick={alCerrar}>
              Listo, ya la copié
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
