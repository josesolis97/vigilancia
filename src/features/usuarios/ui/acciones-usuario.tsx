"use client";

import { KeyRound, Pencil, UserCheck, UserX } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";

import {
  cambiarEstadoUsuarioAccion,
  editarUsuarioAccion,
  restablecerClaveAccion,
} from "../application/acciones";
import type { ObjetivoOpcion, UsuarioFila } from "../application/consultas";
import { ConfirmarAccion } from "./confirmar-accion";
import { DialogoClaveTemporal } from "./dialogo-clave-temporal";
import { FormularioUsuario } from "./formulario-usuario";

type Props = {
  usuario: UsuarioFila;
  objetivos: ObjetivoOpcion[];
  esPropio: boolean;
};

export function AccionesUsuario({ usuario, objetivos, esPropio }: Props) {
  const [editando, setEditando] = useState(false);
  const [clave, setClave] = useState<string | null>(null);

  // Un guardia puede tener asignado un objetivo que ya no esta activo: se conserva visible.
  const opciones = [
    ...objetivos,
    ...usuario.objetivos.filter((o) => !objetivos.some((x) => x.id === o.id)),
  ];

  return (
    <div className="flex flex-wrap justify-end gap-1.5">
      <Dialog open={editando} onOpenChange={setEditando}>
        <DialogTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={`Editar a ${usuario.nombre}`}
          >
            <Pencil className="size-3.5" /> Editar
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader className="mb-2">
            <DialogTitle>Editar usuario</DialogTitle>
            <DialogDescription>
              Podés cambiar el nombre, el rol y los objetivos asignados. El
              email y la empresa no se pueden modificar.
            </DialogDescription>
          </DialogHeader>
          <FormularioUsuario
            modo="editar"
            objetivos={opciones}
            inicial={{
              email: usuario.email,
              nombre: usuario.nombre,
              rol: usuario.rol,
              objetivoIds: usuario.objetivos.map((o) => o.id),
            }}
            rolBloqueado={esPropio}
            enviar={(datos) => editarUsuarioAccion(usuario.id, datos)}
            alExito={() => {
              setEditando(false);
              toast.success("Cambios guardados.");
            }}
          />
        </DialogContent>
      </Dialog>

      {usuario.activo && !esPropio && (
        <ConfirmarAccion
          titulo="Restablecer contraseña"
          descripcion={`Se generará una contraseña temporal para ${usuario.nombre}. La actual dejará de funcionar y deberá cambiarla al ingresar.`}
          etiquetaConfirmar="Restablecer"
          mensajeExito="Contraseña restablecida."
          ejecutar={() => restablecerClaveAccion(usuario.id)}
          alExito={(r) => setClave(r.claveTemporal)}
        >
          <KeyRound className="size-3.5" /> Restablecer clave
        </ConfirmarAccion>
      )}

      {!esPropio &&
        (usuario.activo ? (
          <ConfirmarAccion
            titulo="Desactivar usuario"
            descripcion={`${usuario.nombre} no podrá ingresar ni usar sus sesiones abiertas. Sus registros se conservan y podés reactivarlo cuando quieras.`}
            etiquetaConfirmar="Desactivar"
            mensajeExito="Usuario desactivado."
            destructivo
            ejecutar={() => cambiarEstadoUsuarioAccion(usuario.id, false)}
          >
            <UserX className="size-3.5" /> Desactivar
          </ConfirmarAccion>
        ) : (
          <ConfirmarAccion
            titulo="Reactivar usuario"
            descripcion={`${usuario.nombre} volverá a poder ingresar con su contraseña actual.`}
            etiquetaConfirmar="Reactivar"
            mensajeExito="Usuario reactivado."
            ejecutar={() => cambiarEstadoUsuarioAccion(usuario.id, true)}
          >
            <UserCheck className="size-3.5" /> Reactivar
          </ConfirmarAccion>
        ))}

      {clave && (
        <DialogoClaveTemporal
          email={usuario.email}
          claveTemporal={clave}
          titulo="Contraseña restablecida"
          alCerrar={() => setClave(null)}
        />
      )}
    </div>
  );
}
