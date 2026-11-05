"use client";

import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

import {
  solicitarRecuperacion,
  type EstadoSolicitud,
} from "../application/recuperar-clave";

const inicial: EstadoSolicitud = { enviado: false, error: null };

export function FormularioRecuperar({
  enlaceVencido,
}: {
  enlaceVencido: boolean;
}) {
  const [estado, accion, pendiente] = useActionState(
    solicitarRecuperacion,
    inicial,
  );

  if (estado.enviado) {
    return (
      <div className="space-y-5">
        <div className="border-exito/30 bg-exito-suave text-exito flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p role="status">
            Si el email corresponde a una cuenta, te enviamos un enlace para
            elegir una contraseña nueva. Revisá también la carpeta de spam. El
            enlace vence en una hora.
          </p>
        </div>
        <Button asChild variant="outline" size="lg" className="h-11 w-full">
          <Link href="/login">Volver a ingresar</Link>
        </Button>
      </div>
    );
  }

  const error =
    estado.error ??
    (enlaceVencido
      ? "El enlace no es válido o ya venció. Pedí uno nuevo."
      : null);
  return (
    <form action={accion} className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          placeholder="nombre@empresa.com"
          className="h-11"
          aria-invalid={estado.error ? true : undefined}
          required
        />
      </div>
      {error && (
        <div className="border-peligro/30 bg-peligro-suave text-peligro flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p role="alert">{error}</p>
        </div>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button asChild variant="outline" size="lg" className="h-11">
          <Link href="/login">Volver</Link>
        </Button>
        <Button type="submit" size="lg" className="h-11" disabled={pendiente}>
          {pendiente && <Loader2 className="size-4 animate-spin" />}
          Enviar enlace
        </Button>
      </div>
    </form>
  );
}
