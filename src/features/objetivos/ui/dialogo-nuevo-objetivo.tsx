"use client";

import { Plus } from "lucide-react";

import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";

import { FormularioObjetivo } from "./formularios";

export function DialogoNuevoObjetivo() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" /> Nuevo objetivo
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader className="mb-2">
          <DialogTitle>Nuevo objetivo</DialogTitle>
          <DialogDescription>
            Un objetivo es un puesto o sitio vigilado. Después podrás cargar sus
            puntos de control y asignar guardias.
          </DialogDescription>
        </DialogHeader>
        <FormularioObjetivo />
      </DialogContent>
    </Dialog>
  );
}
