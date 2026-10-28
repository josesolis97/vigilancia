"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { formatearFechaHoraCompleta } from "@/shared/tiempo/formato";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";

import { corregirFichajeAccion } from "../application/acciones-panel";
import type { EventoTurno } from "../domain/panel";
import { FormularioCorreccionFichaje } from "./formulario-correccion-fichaje";

const TIPO = { ingreso: "ingreso", egreso: "egreso" } as const;

export function DialogoCorreccionFichaje({
  evento,
  guardia,
  tz,
}: {
  evento: EventoTurno;
  guardia: string;
  tz: string;
}) {
  const [abierto, setAbierto] = useState(false);
  return (
    <Dialog open={abierto} onOpenChange={setAbierto}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="xs"
          aria-label={`Corregir ${TIPO[evento.tipo]} de ${guardia}`}
        >
          <Pencil /> Corregir
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader className="mb-2">
          <DialogTitle>Corregir {TIPO[evento.tipo]}</DialogTitle>
          <DialogDescription>
            {guardia} · valor actual:{" "}
            {formatearFechaHoraCompleta(evento.instante, tz)}. Indicá el valor
            correcto y por qué se corrige.
          </DialogDescription>
        </DialogHeader>
        <FormularioCorreccionFichaje
          tipoActual={evento.tipo}
          instanteActual={evento.instante}
          tz={tz}
          enviar={(datos, correccionId) =>
            corregirFichajeAccion(evento.id, correccionId, datos)
          }
          alExito={() => {
            setAbierto(false);
            toast.success("Corrección guardada.");
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
