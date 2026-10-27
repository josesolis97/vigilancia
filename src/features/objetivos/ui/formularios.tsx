"use client";

import { Loader2, Plus } from "lucide-react";
import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";

import { Button } from "@/shared/ui/button";
import { Campo } from "@/shared/ui/campo";
import { Label } from "@/shared/ui/label";

import {
  crearObjetivo,
  crearPunto,
  type EstadoFormulario,
} from "../application/acciones";
import { BotonUbicacionTelefono } from "./boton-ubicacion-telefono";

const inicial: EstadoFormulario = { errores: {}, mensaje: null };
const MENSAJE_PUNTO_CREADO = "Punto creado.";

function useAvisoDeEstado(estado: EstadoFormulario) {
  useEffect(() => {
    if (!estado.mensaje) return;
    if (estado.mensaje === MENSAJE_PUNTO_CREADO) toast.success(estado.mensaje);
    else toast.error(estado.mensaje);
  }, [estado]);
}

export function FormularioObjetivo() {
  const [estado, accion, pendiente] = useActionState(crearObjetivo, inicial);
  useAvisoDeEstado(estado);
  return (
    <form action={accion} className="space-y-4">
      <Campo
        nombre="nombre"
        etiqueta="Nombre"
        error={estado.errores.nombre}
        placeholder="Ej.: Planta Norte"
        required
      />
      <Campo
        nombre="direccion"
        etiqueta="Dirección"
        error={estado.errores.direccion}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo
          nombre="lat"
          etiqueta="Latitud"
          ayuda="Opcional. Habilita el control de zona al fichar."
          error={estado.errores.lat}
          inputMode="decimal"
        />
        <Campo
          nombre="lng"
          etiqueta="Longitud"
          ayuda="Opcional."
          error={estado.errores.lng}
          inputMode="decimal"
        />
      </div>
      <BotonUbicacionTelefono />
      <div className="flex justify-end pt-2">
        <Button type="submit" disabled={pendiente}>
          {pendiente ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Plus className="size-4" />
          )}
          Crear objetivo
        </Button>
      </div>
    </form>
  );
}

export function FormularioPunto({ objetivoId }: { objetivoId: string }) {
  const [estado, accion, pendiente] = useActionState(
    crearPunto.bind(null, objetivoId),
    inicial,
  );
  const formulario = useRef<HTMLFormElement>(null);
  useAvisoDeEstado(estado);
  useEffect(() => {
    if (estado.mensaje === MENSAJE_PUNTO_CREADO) formulario.current?.reset();
  }, [estado]);
  return (
    <form ref={formulario} action={accion} className="space-y-4">
      <Campo
        nombre="nombre"
        etiqueta="Nombre del punto"
        error={estado.errores.nombre}
        placeholder="Ej.: Portón principal"
        required
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo
          nombre="lat"
          etiqueta="Latitud"
          error={estado.errores.lat}
          inputMode="decimal"
          required
        />
        <Campo
          nombre="lng"
          etiqueta="Longitud"
          error={estado.errores.lng}
          inputMode="decimal"
          required
        />
        <div className="sm:col-span-2">
          <BotonUbicacionTelefono />
        </div>
        <Campo
          nombre="radio_m"
          etiqueta="Radio (m)"
          ayuda="Distancia máxima para validar el escaneo. Por defecto 30 m."
          error={estado.errores.radio_m}
          inputMode="numeric"
        />
        <Campo
          nombre="orden_sugerido"
          etiqueta="Orden sugerido"
          ayuda="Posición en la ronda recomendada."
          error={estado.errores.orden_sugerido}
          inputMode="numeric"
        />
      </div>
      <div className="flex items-start gap-3">
        <input
          id="interior"
          name="interior"
          type="checkbox"
          className="accent-primary mt-0.5 size-4"
        />
        <div className="space-y-0.5">
          <Label htmlFor="interior">Interior (subsuelo o sótano)</Label>
          <p className="text-muted-foreground text-xs">
            Sin señal de GPS: el escaneo del QR vale aunque el teléfono no tenga
            ubicación o esté lejos.
          </p>
        </div>
      </div>
      <div className="flex justify-end pt-2">
        <Button type="submit" disabled={pendiente}>
          {pendiente ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Plus className="size-4" />
          )}
          Agregar punto
        </Button>
      </div>
    </form>
  );
}
