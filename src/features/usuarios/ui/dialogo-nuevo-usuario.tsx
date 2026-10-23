"use client";

import { UserPlus } from "lucide-react";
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

import { crearUsuarioAccion } from "../application/acciones";
import type { ObjetivoOpcion } from "../application/consultas";
import { DialogoClaveTemporal } from "./dialogo-clave-temporal";
import { FormularioUsuario } from "./formulario-usuario";

export function DialogoNuevoUsuario({
  objetivos,
}: {
  objetivos: ObjetivoOpcion[];
}) {
  const [abierto, setAbierto] = useState(false);
  const [creado, setCreado] = useState<{
    email: string;
    claveTemporal: string;
  } | null>(null);

  return (
    <>
      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogTrigger asChild>
          <Button>
            <UserPlus className="size-4" /> Nuevo usuario
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader className="mb-2">
            <DialogTitle>Nuevo usuario</DialogTitle>
            <DialogDescription>
              Se genera una contraseña temporal que verás una sola vez. La
              persona deberá cambiarla al ingresar.
            </DialogDescription>
          </DialogHeader>
          <FormularioUsuario
            modo="crear"
            objetivos={objetivos}
            enviar={crearUsuarioAccion}
            alExito={(r) => {
              setAbierto(false);
              setCreado({ email: r.email, claveTemporal: r.claveTemporal });
            }}
          />
        </DialogContent>
      </Dialog>
      {creado && (
        <DialogoClaveTemporal
          email={creado.email}
          claveTemporal={creado.claveTemporal}
          titulo="Usuario creado"
          alCerrar={() => setCreado(null)}
        />
      )}
    </>
  );
}
