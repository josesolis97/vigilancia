"use client";

import { FileBarChart, FileDown, Loader2 } from "lucide-react";
import { useId, useState, type FormEvent } from "react";

import { validarRango } from "@/shared/tiempo/rango";
import { Alert, AlertDescription } from "@/shared/ui/alert";
import { Button } from "@/shared/ui/button";
import { Campo } from "@/shared/ui/campo";
import { Card, CardContent } from "@/shared/ui/card";
import { EmptyState } from "@/shared/ui/empty-state";
import { Label } from "@/shared/ui/label";
import { SelectNativo } from "@/shared/ui/select-nativo";

import {
  mensajeDeErrorReporte,
  nombreDeContentDisposition,
  rangoPorDefecto,
} from "../domain/descarga";

export type OpcionObjetivo = { id: string; nombre: string };

/** Dispara la descarga del archivo en el navegador. */
export function guardarArchivo(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  // El navegador ya tomo el blob al hacer click; se libera en el turno siguiente.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

const NOMBRE_POR_DEFECTO = "reporte.pdf";

/**
 * Formulario del reporte PDF: objetivo + rango de fechas (dias locales). Valida con la misma
 * regla que el servidor (desde <= hasta, maximo 31 dias) para avisar antes de pedir, y muestra
 * el error del servidor si igual lo rechaza. `descargar` y `guardar` son inyectables (tests).
 */
export function FormularioReporte({
  objetivos,
  hoy,
  descargar = (url) => fetch(url),
  guardar = guardarArchivo,
}: {
  objetivos: readonly OpcionObjetivo[];
  /** Dia local de hoy en la zona de la empresa (AAAA-MM-DD). */
  hoy: string;
  descargar?: (url: string) => Promise<Response>;
  guardar?: (blob: Blob, nombre: string) => void;
}) {
  const idObjetivo = useId();
  const [objetivoId, setObjetivoId] = useState(objetivos[0]?.id ?? "");
  const inicial = rangoPorDefecto(hoy);
  const [desde, setDesde] = useState(inicial.desde);
  const [hasta, setHasta] = useState(inicial.hasta);
  const [error, setError] = useState<string | null>(null);
  const [generando, setGenerando] = useState(false);

  if (objetivos.length === 0) {
    return (
      <EmptyState
        icono={FileBarChart}
        titulo="No hay objetivos para reportar"
        descripcion="Cuando haya objetivos activos en la empresa vas a poder generar su reporte acá."
      />
    );
  }

  const cambiar = (fn: () => void) => {
    fn();
    setError(null);
  };

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (!desde || !hasta) {
      setError("Completá las fechas «desde» y «hasta».");
      return;
    }
    const rango = validarRango(desde, hasta);
    if (!rango.ok) {
      setError(rango.mensaje);
      return;
    }
    setError(null);
    setGenerando(true);
    try {
      const respuesta = await descargar(
        `/api/reportes/${objetivoId}?desde=${desde}&hasta=${hasta}`,
      );
      if (!respuesta.ok) {
        const cuerpo = await respuesta.json().catch(() => null);
        setError(mensajeDeErrorReporte(respuesta.status, cuerpo));
        return;
      }
      const nombre = nombreDeContentDisposition(
        respuesta.headers.get("content-disposition"),
        NOMBRE_POR_DEFECTO,
      );
      guardar(await respuesta.blob(), nombre);
    } catch {
      setError(mensajeDeErrorReporte(0, null));
    } finally {
      setGenerando(false);
    }
  }

  return (
    <Card className="max-w-2xl">
      <CardContent>
        <form onSubmit={enviar} className="space-y-5" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor={idObjetivo}>Objetivo</Label>
            <SelectNativo
              id={idObjetivo}
              value={objetivoId}
              onChange={(e) => cambiar(() => setObjetivoId(e.target.value))}
            >
              {objetivos.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.nombre}
                </option>
              ))}
            </SelectNativo>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Campo
              nombre="desde"
              etiqueta="Desde"
              type="date"
              value={desde}
              onChange={(e) => cambiar(() => setDesde(e.target.value))}
            />
            <Campo
              nombre="hasta"
              etiqueta="Hasta"
              type="date"
              value={hasta}
              onChange={(e) => cambiar(() => setHasta(e.target.value))}
            />
          </div>
          <p className="text-muted-foreground text-xs">
            Incluye ambos días completos, en hora de Argentina. Máximo 31 días.
          </p>

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <Button type="submit" disabled={generando} aria-busy={generando}>
            {generando ? (
              <>
                <Loader2 className="animate-spin" aria-hidden="true" />
                Generando…
              </>
            ) : (
              <>
                <FileDown aria-hidden="true" />
                Descargar PDF
              </>
            )}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
