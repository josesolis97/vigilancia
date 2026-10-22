"use client";

import { Pencil, Plus } from "lucide-react";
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

import { actualizarTipo, crearTipo } from "../application/acciones-tipos";
import type { TipoNovedad } from "../application/consultas-tipos";
import { FormularioTipo } from "./formulario-tipo";

/** Crear (sin `tipo`) o editar (con `tipo`) un tipo de novedad. */
export function DialogoTipo({ tipo }: { tipo?: TipoNovedad }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <Dialog open={abierto} onOpenChange={setAbierto}>
      <DialogTrigger asChild>
        {tipo ? (
          <Button type="button" variant="outline" size="xs">
            <Pencil className="size-3" /> Editar
          </Button>
        ) : (
          <Button>
            <Plus className="size-4" /> Nuevo tipo
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="mb-2">
          <DialogTitle>
            {tipo ? `Editar "${tipo.nombre}"` : "Nuevo tipo de novedad"}
          </DialogTitle>
          <DialogDescription>
            {tipo
              ? "Los cambios aplican a las novedades que se registren desde ahora."
              : "Los guardias eligen un tipo al registrar cada novedad."}
          </DialogDescription>
        </DialogHeader>
        <FormularioTipo
          accion={tipo ? actualizarTipo.bind(null, tipo.id) : crearTipo}
          etiquetaGuardar={tipo ? "Guardar cambios" : "Crear tipo"}
          valores={
            tipo && {
              nombre: tipo.nombre,
              gravedad: tipo.gravedad,
              requiere_foto: tipo.requiere_foto,
            }
          }
          alExito={() => setAbierto(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
