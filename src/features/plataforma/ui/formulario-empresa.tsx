"use client";

import { Building2, Loader2 } from "lucide-react";
import { startTransition, useState, type FormEvent } from "react";

import { Button } from "@/shared/ui/button";
import { Campo } from "@/shared/ui/campo";

import type { RespuestaCrearEmpresa } from "../application/acciones";

type Props = {
  enviar: (datos: FormData) => Promise<RespuestaCrearEmpresa>;
  alExito: (r: Extract<RespuestaCrearEmpresa, { ok: true }>) => void;
};

export function FormularioEmpresa({ enviar, alExito }: Props) {
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [pendiente, setPendiente] = useState(false);

  // onSubmit + startTransition (no <form action>): asi no se pierde lo tipeado ante un error.
  function alEnviar(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const datos = new FormData(ev.currentTarget);
    setPendiente(true);
    startTransition(async () => {
      try {
        const r = await enviar(datos);
        if (r.ok) {
          setErrores({});
          setMensaje(null);
          alExito(r);
        } else {
          setErrores(r.errores ?? {});
          setMensaje(r.mensaje);
        }
      } catch {
        setMensaje("No se pudo completar la operación. Probá de nuevo.");
      } finally {
        setPendiente(false);
      }
    });
  }

  return (
    <form onSubmit={alEnviar} className="space-y-4" noValidate>
      <Campo
        nombre="nombre"
        etiqueta="Nombre de la empresa"
        autoComplete="off"
        error={errores.nombre}
        required
      />
      <fieldset className="space-y-4">
        <legend className="mb-2 text-sm font-medium">
          Primer administrador
        </legend>
        <Campo
          nombre="adminNombre"
          etiqueta="Nombre y apellido"
          autoComplete="off"
          error={errores.adminNombre}
          required
        />
        <Campo
          nombre="adminEmail"
          etiqueta="Email"
          type="email"
          autoComplete="off"
          placeholder="nombre@empresa.com"
          error={errores.adminEmail}
          required
        />
      </fieldset>
      {mensaje && (
        <p role="alert" className="text-peligro text-sm font-medium">
          {mensaje}
        </p>
      )}
      <div className="flex justify-end">
        <Button type="submit" disabled={pendiente}>
          {pendiente ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Building2 className="size-4" />
          )}
          Crear empresa
        </Button>
      </div>
    </form>
  );
}
