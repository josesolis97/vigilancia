"use client";

import { AlertCircle, Eye, EyeOff, Info, Loader2 } from "lucide-react";
import Link from "next/link";
import {
  startTransition,
  useActionState,
  useState,
  type FormEvent,
} from "react";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

import type { EstadoCambioClave } from "../application/acciones";

type Props = {
  accion: (
    previo: EstadoCambioClave,
    datos: FormData,
  ) => Promise<EstadoCambioClave>;
  /** true cuando entra por clave temporal: no hay a donde volver hasta cambiarla. */
  forzado: boolean;
  /** Destino de «Volver» cuando el cambio es voluntario. */
  volverA?: string;
};

const inicial: EstadoCambioClave = { errores: {}, mensaje: null };

export function CampoClave({
  nombre,
  etiqueta,
  autoComplete,
  error,
}: {
  nombre: string;
  etiqueta: string;
  autoComplete: string;
  error?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="space-y-1.5">
      <Label htmlFor={nombre}>{etiqueta}</Label>
      <div className="relative">
        <Input
          id={nombre}
          name={nombre}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          className="h-11 pr-11"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${nombre}-error` : undefined}
          required
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute top-0.5 right-0.5 size-10"
          aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
          aria-pressed={visible}
          onClick={() => setVisible((v) => !v)}
        >
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </Button>
      </div>
      {error && (
        <p
          id={`${nombre}-error`}
          role="alert"
          className="text-peligro text-xs font-medium"
        >
          {error}
        </p>
      )}
    </div>
  );
}

export function FormularioCambiarClave({
  accion,
  forzado,
  volverA = "/",
}: Props) {
  const [estado, enviar, pendiente] = useActionState(accion, inicial);

  // onSubmit + startTransition: con <form action> React 19 vacia los campos tras cada envio.
  function alEnviar(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const datos = new FormData(ev.currentTarget);
    startTransition(() => enviar(datos));
  }

  const e = estado.errores;
  return (
    <form onSubmit={alEnviar} className="space-y-5">
      {forzado && (
        <div className="border-info/30 bg-info-suave text-info flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            Ingresaste con una clave temporal. Elegí una contraseña propia para
            continuar.
          </p>
        </div>
      )}
      <CampoClave
        nombre="actual"
        etiqueta="Contraseña actual"
        autoComplete="current-password"
        error={e.actual}
      />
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
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {!forzado && (
          <Button asChild variant="outline" size="lg" className="h-11">
            <Link href={volverA}>Volver</Link>
          </Button>
        )}
        <Button type="submit" size="lg" className="h-11" disabled={pendiente}>
          {pendiente && <Loader2 className="size-4 animate-spin" />}
          Cambiar contraseña
        </Button>
      </div>
    </form>
  );
}
