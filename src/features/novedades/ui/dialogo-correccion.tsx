"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";

import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";

import { corregirNovedad } from "../application/acciones";
import type { NovedadLibro } from "../domain/libro";
import { FormularioCorreccion } from "./formulario-correccion";

type Props = {
  novedad: NovedadLibro;
  tipoActualId: string;
  tipos: { id: string; nombre: string; activo: boolean }[];
};

export function DialogoCorreccion({ novedad, tipoActualId, tipos }: Props) {
  const [abierto, setAbierto] = useState(false);
  return (
    <Dialog open={abierto} onOpenChange={setAbierto}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <Pencil className="size-4" /> Corregir
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader className="mb-2">
          <DialogTitle>Corregir novedad</DialogTitle>
          <DialogDescription>
            Se registra una nueva versión; la original queda en el historial.
          </DialogDescription>
        </DialogHeader>
        <FormularioCorreccion
          accion={corregirNovedad.bind(null, novedad.id)}
          tipos={tipos}
          tipoActualId={tipoActualId}
          textoActual={novedad.texto}
          alExito={() => setAbierto(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
