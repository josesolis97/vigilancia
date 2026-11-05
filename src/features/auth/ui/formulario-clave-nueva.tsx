"use client";

import { AlertCircle, Loader2 } from "lucide-react";
import { startTransition, useActionState, type FormEvent } from "react";

import { CampoClave } from "@/features/usuarios/ui/formulario-cambiar-clave";
import { Button } from "@/shared/ui/button";

import {
  guardarClaveNueva,
  type EstadoClaveNueva,
} from "../application/recuperar-clave";

const inicial: EstadoClaveNueva = { errores: {}, mensaje: null };

export function FormularioClaveNueva() {
  const [estado, enviar, pendiente] = useActionState(
    guardarClaveNueva,
    inicial,
  );

  // onSubmit + startTransition: con <form action> React 19 vacia los campos tras cada envio.
  function alEnviar(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const datos = new FormData(ev.currentTarget);
    startTransition(() => enviar(datos));
  }

  const e = estado.errores;
  return (
    <form onSubmit={alEnviar} className="space-y-5">
      <div className="space-y-2">
        <CampoClave
          nombre="nueva"
          etiqueta="Contraseña nueva"
          autoComplete="new-password"
          error={e.nueva}
        />
        <p className="text-muted-foreground text-xs">
          Al menos 10 caracteres, con mayúscula, minúscula y número.
        </p>
      </div>
      <CampoClave
        nombre="confirmacion"
        etiqueta="Repetir contraseña nueva"
        autoComplete="new-password"
        error={e.confirmacion}
      />
      {estado.mensaje && Object.keys(e).length === 0 && (
        <div className="border-peligro/30 bg-peligro-suave text-peligro flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p role="alert">{estado.mensaje}</p>
        </div>
      )}
      <Button
        type="submit"
        size="lg"
        className="h-11 w-full"
        disabled={pendiente}
      >
        {pendiente && <Loader2 className="size-4 animate-spin" />}
        Guardar contraseña
      </Button>
    </form>
  );
}
