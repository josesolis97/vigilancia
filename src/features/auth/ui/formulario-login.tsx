"use client";

import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";

import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

import { iniciarSesion, type EstadoLogin } from "../application/iniciar-sesion";

const inicial: EstadoLogin = { error: null };

export function FormularioLogin() {
  const [estado, accion, pendiente] = useActionState(iniciarSesion, inicial);
  const [visible, setVisible] = useState(false);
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
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="password">Contraseña</Label>
          <Link
            href="/recuperar-clave"
            className="text-muted-foreground hover:text-foreground text-sm underline-offset-4 hover:underline"
          >
            ¿Olvidaste tu contraseña?
          </Link>
        </div>
        <div className="relative">
          <Input
            id="password"
            name="password"
            type={visible ? "text" : "password"}
            autoComplete="current-password"
            className="h-11 pr-11"
            aria-invalid={estado.error ? true : undefined}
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
            {visible ? (
              <EyeOff className="size-4" />
            ) : (
              <Eye className="size-4" />
            )}
          </Button>
        </div>
      </div>
      {estado.error && (
        <div className="border-peligro/30 bg-peligro-suave text-peligro flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p role="alert">{estado.error}</p>
        </div>
      )}
      <Button
        type="submit"
        size="lg"
        className="h-11 w-full"
        disabled={pendiente}
      >
        {pendiente && <Loader2 className="size-4 animate-spin" />}
        Ingresar
      </Button>
    </form>
  );
}
