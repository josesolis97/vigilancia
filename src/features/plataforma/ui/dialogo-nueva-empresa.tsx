"use client";

import { Building2 } from "lucide-react";
import { useState } from "react";

import { DialogoClaveTemporal } from "@/features/usuarios/ui/dialogo-clave-temporal";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";

import { crearEmpresaAccion } from "../application/acciones";
import { FormularioEmpresa } from "./formulario-empresa";

export function DialogoNuevaEmpresa() {
  const [abierto, setAbierto] = useState(false);
  const [creada, setCreada] = useState<{
    email: string;
    claveTemporal: string;
  } | null>(null);

  return (
    <>
      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogTrigger asChild>
          <Button>
            <Building2 className="size-4" /> Nueva empresa
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader className="mb-2">
            <DialogTitle>Nueva empresa</DialogTitle>
            <DialogDescription>
              Se crea la empresa con su primer administrador y una contraseña
              temporal que verás una sola vez. Desde ahí, el administrador carga
              sus objetivos, rondas y usuarios.
            </DialogDescription>
          </DialogHeader>
          <FormularioEmpresa
            enviar={crearEmpresaAccion}
            alExito={(r) => {
              setAbierto(false);
              setCreada({ email: r.email, claveTemporal: r.claveTemporal });
            }}
          />
        </DialogContent>
      </Dialog>
      {creada && (
        <DialogoClaveTemporal
          email={creada.email}
          claveTemporal={creada.claveTemporal}
          titulo="Empresa creada"
          alCerrar={() => setCreada(null)}
        />
      )}
    </>
  );
}
