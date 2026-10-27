"use client";

import { Loader2, LocateFixed } from "lucide-react";
import { useRef, useState } from "react";

import {
  UbicacionError,
  type CodigoUbicacion,
  type UbicacionPort,
} from "@/features/fichaje/application/ubicacion-port";
import { crearUbicacionNavegador } from "@/features/fichaje/infrastructure/ubicacion-navegador";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";

/** Por encima de esto se avisa: conviene reintentar al aire libre o corregir a mano. */
const PRECISION_ACEPTABLE_M = 30;

const MSG_ERROR: Record<CodigoUbicacion, string> = {
  permiso_denegado:
    "Sin permiso de ubicación: habilitalo en el navegador o cargá las coordenadas a mano.",
  no_disponible:
    "No se pudo obtener la ubicación. Cargá las coordenadas a mano.",
  timeout:
    "La ubicación tardó demasiado. Reintentá o cargá las coordenadas a mano.",
};

type Estado =
  | { fase: "reposo" }
  | { fase: "leyendo" }
  | { fase: "ok"; precisionM: number }
  | { fase: "error"; mensaje: string };

/** Escribe en un input no controlado y avisa a React/al formulario del cambio. */
function escribir(input: Element | null, valor: string) {
  if (!(input instanceof HTMLInputElement)) return;
  input.value = valor;
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Completa los campos `lat` y `lng` del formulario que lo contiene con una lectura puntual
 * del telefono. Los campos siguen editables: el admin puede corregir o cargar a mano.
 */
export function BotonUbicacionTelefono({
  ubicacion,
}: {
  /** Inyectable para tests; por defecto, geolocalizacion del navegador. */
  ubicacion?: UbicacionPort;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [estado, setEstado] = useState<Estado>({ fase: "reposo" });

  async function tomar() {
    setEstado({ fase: "leyendo" });
    try {
      const p = await (
        ubicacion ?? crearUbicacionNavegador()
      ).posicionPuntual();
      const form = ref.current?.closest("form");
      escribir(form?.querySelector('[name="lat"]') ?? null, p.lat.toFixed(6));
      escribir(form?.querySelector('[name="lng"]') ?? null, p.lng.toFixed(6));
      setEstado({ fase: "ok", precisionM: p.precisionM });
    } catch (e) {
      setEstado({
        fase: "error",
        mensaje:
          MSG_ERROR[e instanceof UbicacionError ? e.codigo : "no_disponible"],
      });
    }
  }

  const imprecisa =
    estado.fase === "ok" && estado.precisionM > PRECISION_ACEPTABLE_M;

  return (
    <div ref={ref} className="space-y-1.5">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={tomar}
        disabled={estado.fase === "leyendo"}
      >
        {estado.fase === "leyendo" ? (
          <Loader2 className="size-4 animate-spin" />
        ) : (
          <LocateFixed className="size-4" />
        )}
        Usar ubicación del teléfono
      </Button>
      {estado.fase === "ok" && (
        <p
          role="status"
          className={cn(
            "text-xs",
            imprecisa ? "text-advertencia" : "text-exito",
          )}
        >
          {imprecisa
            ? `Ubicación poco precisa (±${Math.round(estado.precisionM)} m). Reintentá al aire libre o corregí las coordenadas a mano.`
            : `Ubicación cargada (±${Math.round(estado.precisionM)} m). Podés corregirla a mano.`}
        </p>
      )}
      {estado.fase === "error" && (
        <p role="alert" className="text-peligro text-xs font-medium">
          {estado.mensaje}
        </p>
      )}
    </div>
  );
}
